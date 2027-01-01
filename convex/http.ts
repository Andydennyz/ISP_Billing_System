import { httpRouter } from "convex/server";
import { httpAction } from "./_generated/server";
import { internal } from "./_generated/api";
import type { ActionCtx } from "./_generated/server";
import type { Id } from "./_generated/dataModel.d.ts";
import { getAuthToken, redactSensitiveJson } from "./http_utils.ts";
import { registerServerRoutes } from "./server_routes.ts";
import { registerRouterRoutes } from "./router_routes.ts";

const http = httpRouter();

registerServerRoutes(http);
registerRouterRoutes(http);

http.route({
  path: "/api/v1/health",
  method: "GET",
  handler: httpAction(async () =>
    jsonResponse({ ok: true, service: "isp-billing-api", apiVersion: "v1" }),
  ),
});

// RADIUS endpoints expose subscriber credentials, so only a registered network
// server (holding its token) may call them.
async function getRegisteredServerId(ctx: ActionCtx, req: Request): Promise<Id<"network_servers"> | null> {
  const token = getAuthToken(req);
  if (!token) return null;
  return await ctx.runQuery(internal.servers.findByToken, { token });
}

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "Content-Type": "application/json",
      "Access-Control-Allow-Origin": "*",
    },
  });
}

function parseMpesaCallback(payload: unknown) {
  if (typeof payload !== "object" || payload === null || Array.isArray(payload)) return null;
  const body = (payload as Record<string, unknown>).Body;
  if (typeof body !== "object" || body === null || Array.isArray(body)) return null;
  const callback = (body as Record<string, unknown>).stkCallback;
  if (typeof callback !== "object" || callback === null || Array.isArray(callback)) return null;
  const callbackRecord = callback as Record<string, unknown>;
  const checkoutRequestId = callbackRecord.CheckoutRequestID;
  const resultCode = callbackRecord.ResultCode;
  const normalizedResultCode = String(resultCode ?? "");
  if (
    typeof checkoutRequestId !== "string" ||
    !checkoutRequestId ||
    checkoutRequestId.length > 128 ||
    (typeof resultCode !== "number" && typeof resultCode !== "string") ||
    !/^\d+$/.test(normalizedResultCode)
  ) {
    return null;
  }

  const callbackMetadata = callbackRecord.CallbackMetadata;
  const items =
    typeof callbackMetadata === "object" &&
    callbackMetadata !== null &&
    !Array.isArray(callbackMetadata) &&
    Array.isArray((callbackMetadata as Record<string, unknown>).Item)
      ? ((callbackMetadata as Record<string, unknown>).Item as unknown[])
      : [];
  const metadata: { name: string; value?: string | number }[] = [];
  for (const item of items) {
    if (typeof item !== "object" || item === null || Array.isArray(item)) continue;
    const itemRecord = item as Record<string, unknown>;
    if (typeof itemRecord.Name !== "string") continue;
    const value = itemRecord.Value;
    if (value === undefined || value === null) {
      metadata.push({ name: itemRecord.Name });
    } else if (typeof value === "string" || typeof value === "number") {
      metadata.push({ name: itemRecord.Name, value });
    } else {
      return null;
    }
  }
  return { checkoutRequestId, metadata };
}

http.route({
  path: "/api/payments/mpesa/callback",
  method: "POST",
  handler: httpAction(async (ctx, req) => {
    const contentLength = Number(req.headers.get("content-length") ?? 0);
    if (Number.isFinite(contentLength) && contentLength > 65_536) {
      return jsonResponse({ error: "Request is too large" }, 413);
    }

    let payload: unknown;
    try {
      payload = await req.json();
    } catch {
      return jsonResponse({ error: "Invalid JSON" }, 400);
    }
    const callback = parseMpesaCallback(payload);
    if (!callback) return jsonResponse({ error: "Invalid M-Pesa callback" }, 400);

    await ctx.runAction(internal.payments.processDarajaCallback, callback);
    return jsonResponse({ ResultCode: 0, ResultDesc: "Accepted" });
  }),
});

// ─── POST /api/radius/authorize ───────────────────────────────────────────────
// Called by rlm_rest for authorization. Returns RADIUS attributes for the user.
http.route({
  path: "/api/radius/authorize",
  method: "POST",
  handler: httpAction(async (ctx, req) => {
    const serverId = await getRegisteredServerId(ctx, req);
    if (!serverId) return jsonResponse({ reply_message: "Unauthorized" }, 401);
    let body: Record<string, string> = {};
    try {
      body = (await req.json()) as Record<string, string>;
    } catch {
      return jsonResponse({ reply_message: "Invalid JSON" }, 400);
    }

    const username = typeof body["User-Name"] === "string"
      ? body["User-Name"]
      : typeof body.username === "string" ? body.username : "";
    const nasIdentifier: string | undefined = body["NAS-Identifier"] ?? body.nas_identifier;
    const nasIpAddress: string | undefined = body["NAS-IP-Address"] ?? body.nas_ip;

    if (!username) {
      return jsonResponse({ reply_message: "Missing User-Name" }, 400);
    }

    const router = await ctx.runQuery(internal.radius_helpers.findRouterByNas, {
      serverId,
      nasIdentifier,
      nasIpAddress,
    });
    const requestAttrs = redactSensitiveJson(body);
    if (!router) return jsonResponse({ reply_message: "Unknown NAS for this network server" }, 403);

    const subscriber = await ctx.runQuery(internal.radius_helpers.findSubscriberByUsername, {
      username,
      includeCredential: true,
    });

    if (!subscriber) {
      await ctx.runMutation(internal.radius.logAndReject, {
        type: "authorize",
        username,
        nasIdentifier,
        nasIpAddress,
        requestAttrs,
        responseCode: "reject",
        rejectReason: "Subscriber not found",
        routerId: router?._id,
      });
      return jsonResponse({ reply_message: "User not found" }, 404);
    }

    if (subscriber.status !== "active") {
      await ctx.runMutation(internal.radius.logAndReject, {
        type: "authorize",
        username,
        nasIdentifier,
        nasIpAddress,
        requestAttrs,
        responseCode: "reject",
        rejectReason: `Account ${subscriber.status}`,
        routerId: router?._id,
      });
      return jsonResponse({ reply_message: `Account ${subscriber.status}` }, 403);
    }

    if (!subscriber.pppoePassword || subscriber.connectionType === "static") {
      await ctx.runMutation(internal.radius.logAndReject, {
        type: "authorize",
        username,
        nasIdentifier,
        nasIpAddress,
        requestAttrs,
        responseCode: "reject",
        rejectReason: "PPPoE credentials are not configured",
        routerId: router?._id,
      });
      return jsonResponse({ reply_message: "Credentials are not configured" }, 403);
    }

    if (subscriber.pppoePasswordNeedsEncryption) {
      await ctx.runMutation(internal.radius_helpers.encryptLegacyPppoePassword, {
        subscriberId: subscriber._id,
        expectedPassword: subscriber.pppoePassword,
      });
    }

    // Load package for bandwidth limits
    const pkg = subscriber.packageId ? await ctx.runQuery(internal.radius_helpers.getPackage, { packageId: subscriber.packageId }) : null;

    // Build RADIUS reply attributes
    const replyAttrs: Record<string, string | number> = {
      "Cleartext-Password": subscriber.pppoePassword,
    };

    if (subscriber.ipAddress) {
      replyAttrs["Framed-IP-Address"] = subscriber.ipAddress;
      replyAttrs["Framed-IP-Netmask"] = "255.255.255.255";
    }

    if (pkg) {
      // MikroTik rate-limit format: rx/tx (download/upload from client perspective)
      const rateLimit = `${pkg.downloadSpeed}M/${pkg.uploadSpeed}M`;
      replyAttrs["Mikrotik-Rate-Limit"] = rateLimit;
      replyAttrs["WISPr-Bandwidth-Max-Down"] = pkg.downloadSpeed * 1000000;
      replyAttrs["WISPr-Bandwidth-Max-Up"] = pkg.uploadSpeed * 1000000;
    }

    const responseAttrs = redactSensitiveJson(replyAttrs);

    await ctx.runMutation(internal.radius.logAndAccept, {
      type: "authorize",
      username,
      nasIdentifier,
      nasIpAddress,
      requestAttrs,
      responseAttrs,
      routerId: router?._id,
    });

    // FreeRADIUS rlm_rest format: list-prefixed names with an operator.
    // The password goes in the control list; everything else is sent to the NAS.
    const restAttrs: Record<string, { op: string; value: string | number }> = {};
    for (const [name, value] of Object.entries(replyAttrs)) {
      if (name === "Cleartext-Password") {
        restAttrs["control:Cleartext-Password"] = { op: ":=", value };
      } else {
        restAttrs[`reply:${name}`] = { op: "=", value };
      }
    }

    return jsonResponse(restAttrs, 200);
  }),
});

// ─── POST /api/radius/authenticate ───────────────────────────────────────────
// Called by rlm_rest for PAP/CHAP authentication.
http.route({
  path: "/api/radius/authenticate",
  method: "POST",
  handler: httpAction(async (ctx, req) => {
    const serverId = await getRegisteredServerId(ctx, req);
    if (!serverId) return jsonResponse({ reply_message: "Unauthorized" }, 401);
    let body: Record<string, string> = {};
    try {
      body = (await req.json()) as Record<string, string>;
    } catch {
      return jsonResponse({ reply_message: "Invalid JSON" }, 400);
    }

    const username = typeof body["User-Name"] === "string"
      ? body["User-Name"]
      : typeof body.username === "string" ? body.username : "";
    const password = typeof body["User-Password"] === "string"
      ? body["User-Password"]
      : typeof body.password === "string" ? body.password : "";
    const nasIdentifier: string | undefined = body["NAS-Identifier"] ?? body.nas_identifier;
    const nasIpAddress: string | undefined = body["NAS-IP-Address"] ?? body.nas_ip;

    if (!username || !password) return jsonResponse({ reply_message: "Missing credentials" }, 400);

    const requestAttrs = redactSensitiveJson(body);
    const router = await ctx.runQuery(internal.radius_helpers.findRouterByNas, {
      serverId,
      nasIdentifier,
      nasIpAddress,
    });
    if (!router) return jsonResponse({ reply_message: "Unknown NAS for this network server" }, 403);
    const subscriber = await ctx.runQuery(internal.radius_helpers.findSubscriberByUsername, {
      username,
      includeCredential: true,
    });

    if (!subscriber) {
      await ctx.runMutation(internal.radius.logAndReject, {
        type: "authenticate",
        username,
        nasIdentifier,
        nasIpAddress,
        requestAttrs,
        responseCode: "reject",
        rejectReason: "Subscriber not found",
        routerId: router?._id,
      });
      return jsonResponse({ reply_message: "Authentication failed" }, 401);
    }

    if (subscriber.status !== "active") {
      await ctx.runMutation(internal.radius.logAndReject, {
        type: "authenticate",
        username,
        nasIdentifier,
        nasIpAddress,
        requestAttrs,
        responseCode: "reject",
        rejectReason: `Account ${subscriber.status}`,
        routerId: router?._id,
      });
      return jsonResponse({ reply_message: `Account ${subscriber.status}` }, 403);
    }

    if (!subscriber.pppoePassword || subscriber.connectionType === "static") {
      await ctx.runMutation(internal.radius.logAndReject, {
        type: "authenticate",
        username,
        nasIdentifier,
        nasIpAddress,
        requestAttrs,
        responseCode: "reject",
        rejectReason: "PPPoE credentials are not configured",
        routerId: router?._id,
      });
      return jsonResponse({ reply_message: "Authentication failed" }, 401);
    }

    const storedPassword = subscriber.pppoePassword;
    if (storedPassword !== password) {
      await ctx.runMutation(internal.radius.logAndReject, {
        type: "authenticate",
        username,
        nasIdentifier,
        nasIpAddress,
        requestAttrs,
        responseCode: "reject",
        rejectReason: "Invalid password",
        routerId: router?._id,
      });
      return jsonResponse({ reply_message: "Authentication failed" }, 401);
    }

    if (subscriber.pppoePasswordNeedsEncryption) {
      await ctx.runMutation(internal.radius_helpers.encryptLegacyPppoePassword, {
        subscriberId: subscriber._id,
        expectedPassword: storedPassword,
      });
    }

    await ctx.runMutation(internal.radius.logAndAccept, {
      type: "authenticate",
      username,
      nasIdentifier,
      nasIpAddress,
      requestAttrs,
      routerId: router?._id,
    });

    return jsonResponse({ reply_message: "Authentication successful" }, 200);
  }),
});

// ─── POST /api/radius/accounting ─────────────────────────────────────────────
// Called by rlm_rest for RADIUS accounting (Start/Interim-Update/Stop).
http.route({
  path: "/api/radius/accounting",
  method: "POST",
  handler: httpAction(async (ctx, req) => {
    const serverId = await getRegisteredServerId(ctx, req);
    if (!serverId) return jsonResponse({ reply_message: "Unauthorized" }, 401);
    let body: Record<string, string | number> = {};
    try {
      body = (await req.json()) as Record<string, string | number>;
    } catch {
      return jsonResponse({ reply_message: "Invalid JSON" }, 400);
    }

    const username = String(body["User-Name"] ?? body.username ?? "");
    const sessionId = String(body["Acct-Session-Id"] ?? body.acct_session_id ?? "");
    const statusType = String(body["Acct-Status-Type"] ?? body.acct_status_type ?? "").toLowerCase();
    const nasIdentifier = String(body["NAS-Identifier"] ?? body.nas_identifier ?? "");
    const nasIpAddress = String(body["NAS-IP-Address"] ?? body.nas_ip ?? "");

    if (!sessionId || !username) {
      return jsonResponse({ reply_message: "Missing Acct-Session-Id or User-Name" }, 400);
    }

    const router = await ctx.runQuery(internal.radius_helpers.findRouterByNas, {
      serverId,
      nasIdentifier,
      nasIpAddress,
    });
    if (!router) return jsonResponse({ reply_message: "Unknown NAS for this network server" }, 403);
    const subscriber = await ctx.runQuery(internal.radius_helpers.findSubscriberByUsername, {
      username,
      includeCredential: false,
    });

    const sessionStatus = statusType === "stop" ? "stopped" : statusType === "interim-update" ? "interim" : "active";
    const now = new Date().toISOString();

    // Determine connection type from subscriber or default pppoe
    const connectionType = subscriber?.connectionType ?? "pppoe";

    await ctx.runMutation(internal.radius.upsertSession, {
      sessionId,
      routerId: router?._id,
      subscriberId: subscriber?._id,
      username,
      nasIdentifier,
      nasIpAddress: nasIpAddress || undefined,
      framedIpAddress: body["Framed-IP-Address"] ? String(body["Framed-IP-Address"]) : undefined,
      calledStationId: body["Called-Station-Id"] ? String(body["Called-Station-Id"]) : undefined,
      callingStationId: body["Calling-Station-Id"] ? String(body["Calling-Station-Id"]) : undefined,
      status: sessionStatus,
      startTime: body["Event-Timestamp"] ? String(body["Event-Timestamp"]) : now,
      stopTime: statusType === "stop" ? now : undefined,
      sessionTime: body["Acct-Session-Time"] ? Number(body["Acct-Session-Time"]) : undefined,
      inputOctets: body["Acct-Input-Octets"] ? Number(body["Acct-Input-Octets"]) : undefined,
      outputOctets: body["Acct-Output-Octets"] ? Number(body["Acct-Output-Octets"]) : undefined,
      inputGigawords: body["Acct-Input-Gigawords"] ? Number(body["Acct-Input-Gigawords"]) : undefined,
      outputGigawords: body["Acct-Output-Gigawords"] ? Number(body["Acct-Output-Gigawords"]) : undefined,
      terminateCause: body["Acct-Terminate-Cause"] ? String(body["Acct-Terminate-Cause"]) : undefined,
      connectionType,
    });

    await ctx.runMutation(internal.radius.logAndAccept, {
      type: "accounting",
      username,
      nasIdentifier: nasIdentifier || undefined,
      nasIpAddress: nasIpAddress || undefined,
      requestAttrs: JSON.stringify(body),
      routerId: router?._id,
    });

    return jsonResponse({ reply_message: "Accounting recorded" }, 200);
  }),
});

// ─── OPTIONS preflight ────────────────────────────────────────────────────────
for (const path of ["/api/radius/authorize", "/api/radius/authenticate", "/api/radius/accounting"]) {
  http.route({
    path,
    method: "OPTIONS",
    handler: httpAction(async () => {
      return new Response(null, {
        status: 204,
        headers: {
          "Access-Control-Allow-Origin": "*",
          "Access-Control-Allow-Methods": "POST, OPTIONS",
          "Access-Control-Allow-Headers": "Content-Type, Authorization",
        },
      });
    }),
  });
}

export default http;
