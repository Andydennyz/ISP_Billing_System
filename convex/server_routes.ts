import type { HttpRouter } from "convex/server";
import { httpAction } from "./_generated/server";
import { internal } from "./_generated/api";
import { getBearerToken, jsonResponse, readJsonObject } from "./http_utils.ts";
import { MAX_ROUTERS_PER_SERVER, type PeerHandshake } from "./router_health.ts";
import { WG_KEY_PATTERN } from "./router_network.ts";

function asCount(value: unknown): number {
  return typeof value === "number" && Number.isFinite(value) && value >= 0 ? Math.floor(value) : 0;
}

/** Validates the agent's `handshakes` list; undefined means an older agent. */
function parseHandshakes(value: unknown): PeerHandshake[] | undefined {
  if (!Array.isArray(value)) return undefined;
  const result: PeerHandshake[] = [];
  for (const item of value.slice(0, MAX_ROUTERS_PER_SERVER)) {
    if (typeof item !== "object" || item === null) continue;
    const key: unknown = Reflect.get(item, "key");
    const age: unknown = Reflect.get(item, "ageSeconds");
    if (typeof key !== "string" || !WG_KEY_PATTERN.test(key)) continue;
    if (typeof age !== "number" || !Number.isFinite(age)) continue;
    result.push({ key, ageSeconds: Math.floor(age) });
  }
  return result;
}

/** Endpoints called by the generated Linux install script and its agent. */
export function registerServerRoutes(http: HttpRouter): void {
  // POST /api/servers/register — first check-in after the install script runs
  http.route({
    path: "/api/servers/register",
    method: "POST",
    handler: httpAction(async (ctx, req) => {
      const token = getBearerToken(req);
      const body = await readJsonObject(req);
      if (!token) return jsonResponse({ ok: false, error: "Missing token" }, 401);
      if (!body || typeof body.publicKey !== "string") {
        return jsonResponse({ ok: false, error: "publicKey is required" }, 400);
      }

      try {
        const result = await ctx.runMutation(internal.servers.register, {
          token,
          publicKey: body.publicKey,
          hostname: typeof body.hostname === "string" ? body.hostname : undefined,
        });
        if (!result) return jsonResponse({ ok: false, error: "Invalid token" }, 401);
        return jsonResponse({ ok: true, ...result });
      } catch {
        return jsonResponse({ ok: false, error: "Invalid registration data" }, 400);
      }
    }),
  });

  // POST /api/servers/heartbeat — sent every minute by the server agent
  http.route({
    path: "/api/servers/heartbeat",
    method: "POST",
    handler: httpAction(async (ctx, req) => {
      const token = getBearerToken(req);
      const body = await readJsonObject(req);
      if (!token) return jsonResponse({ ok: false, error: "Missing token" }, 401);
      if (!body) return jsonResponse({ ok: false, error: "Invalid JSON" }, 400);

      const accepted = await ctx.runMutation(internal.servers.heartbeat, {
        token,
        wireguardActive: body.wireguardActive === true,
        radiusActive: body.radiusActive === true,
        peerCount: asCount(body.peerCount),
        connectedPeers: asCount(body.connectedPeers),
        handshakes: parseHandshakes(body.handshakes),
      });
      if (!accepted) return jsonResponse({ ok: false, error: "Invalid token" }, 401);
      return jsonResponse({ ok: true });
    }),
  });
}
