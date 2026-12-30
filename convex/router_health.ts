import type { MutationCtx } from "./_generated/server";
import type { Doc, Id } from "./_generated/dataModel.d.ts";

export const MAX_ROUTERS_PER_SERVER = 253;

// WireGuard re-handshakes about every 2 minutes on a live tunnel with keepalive.
export const HANDSHAKE_FRESH_SECONDS = 180;

// RADIUS traffic is bursty; record it at most once a minute per router.
const RADIUS_TOUCH_INTERVAL_MS = 60 * 1000;

export type PeerHandshake = { key: string; ageSeconds: number };

type HealthPatch = Partial<Pick<Doc<"routers">, "peerInstalled" | "handshakeAt" | "status" | "lastSeen">>;

/** What a heartbeat changes on one router. Returns null when nothing changed. */
export function computeRouterHealthPatch(
  router: Pick<Doc<"routers">, "publicKey" | "peerInstalled" | "handshakeAt" | "status" | "lastSeen">,
  handshakes: Map<string, number>,
  nowMs: number,
): HealthPatch | null {
  if (!router.publicKey) return null;
  const age = handshakes.get(router.publicKey);
  const peerInstalled = age !== undefined;
  // A negative age means the peer exists but has never completed a handshake.
  const handshakeAt =
    age !== undefined && age >= 0 ? new Date(nowMs - age * 1000).toISOString() : router.handshakeAt;
  const online = age !== undefined && age >= 0 && age < HANDSHAKE_FRESH_SECONDS;
  const status = online ? "online" : router.handshakeAt || handshakeAt ? "offline" : router.status;

  const patch: HealthPatch = {};
  if (router.peerInstalled !== peerInstalled) patch.peerInstalled = peerInstalled;
  // Ignore jitter of a few seconds so a steady tunnel does not rewrite every minute.
  const prev = router.handshakeAt ? new Date(router.handshakeAt).getTime() : 0;
  const next = handshakeAt ? new Date(handshakeAt).getTime() : 0;
  if (handshakeAt && Math.abs(next - prev) > 5000) patch.handshakeAt = handshakeAt;
  if (status !== router.status) patch.status = status;
  if (online) patch.lastSeen = new Date(nowMs).toISOString();
  return Object.keys(patch).length ? patch : null;
}

/** Applies a server heartbeat's WireGuard handshakes to the routers on that server. */
export async function applyPeerHandshakes(
  ctx: MutationCtx,
  serverId: Id<"network_servers">,
  handshakes: PeerHandshake[],
): Promise<void> {
  const byKey = new Map(handshakes.map((h) => [h.key, h.ageSeconds]));
  const routers = await ctx.db
    .query("routers")
    .withIndex("by_server", (q) => q.eq("serverId", serverId))
    .take(MAX_ROUTERS_PER_SERVER);
  const now = Date.now();
  for (const router of routers) {
    const patch = computeRouterHealthPatch(router, byKey, now);
    if (patch) await ctx.db.patch("routers", router._id, patch);
  }
}

/** Records that a router reached RADIUS, throttled to avoid a write per request. */
export async function touchRouterRadius(ctx: MutationCtx, routerId: Id<"routers">): Promise<void> {
  const router = await ctx.db.get("routers", routerId);
  if (!router) return;
  const last = router.lastRadiusAt ? new Date(router.lastRadiusAt).getTime() : 0;
  if (Date.now() - last < RADIUS_TOUCH_INTERVAL_MS) return;
  await ctx.db.patch("routers", routerId, { lastRadiusAt: new Date().toISOString() });
}
