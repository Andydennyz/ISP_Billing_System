import type { HttpRouter } from "convex/server";
import { httpAction } from "./_generated/server";
import { internal } from "./_generated/api";
import { getBearerToken, readJsonObject } from "./http_utils.ts";

// RouterOS `/tool fetch` reads plain text far more easily than JSON.
function textResponse(body: string, status = 200): Response {
  return new Response(body, { status, headers: { "Content-Type": "text/plain" } });
}

const REGISTER_ERRORS: Record<string, string> = {
  "invalid-token": "This script was already used or is invalid. Get a new script from the dashboard.",
  "invalid-key": "The router sent an invalid WireGuard key.",
  "key-in-use": "This WireGuard key belongs to another router.",
};

/** Endpoints called by MikroTik routers and by network servers for peers. */
export function registerRouterRoutes(http: HttpRouter): void {
  // POST /api/routers/register — one-time check-in from the RouterOS script
  http.route({
    path: "/api/routers/register",
    method: "POST",
    handler: httpAction(async (ctx, req) => {
      const token = getBearerToken(req);
      if (!token) return textResponse("missing token", 401);
      const body = await readJsonObject(req);
      if (!body || typeof body.publicKey !== "string") return textResponse("publicKey is required", 400);

      const result = await ctx.runMutation(internal.router_onboarding.register, {
        token,
        publicKey: body.publicKey.trim(),
        model: typeof body.model === "string" ? body.model : undefined,
      });
      if (!result.ok) return textResponse(REGISTER_ERRORS[result.error] ?? result.error, result.status);
      return textResponse("registered");
    }),
  });

  // GET /api/servers/peers — the server agent syncs its WireGuard peers from this
  http.route({
    path: "/api/servers/peers",
    method: "GET",
    handler: httpAction(async (ctx, req) => {
      const token = getBearerToken(req);
      if (!token) return textResponse("missing token", 401);
      const peers = await ctx.runQuery(internal.router_onboarding.listPeersForServer, { token });
      if (peers === null) return textResponse("invalid token", 401);
      return textResponse(peers.length ? `${peers.join("\n")}\n` : "");
    }),
  });
}
