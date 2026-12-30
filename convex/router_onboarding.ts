import { v, ConvexError } from "convex/values";
import { internalMutation, internalQuery, mutation, query } from "./_generated/server";
import type { MutationCtx, QueryCtx } from "./_generated/server";
import type { Id } from "./_generated/dataModel.d.ts";
import {
  INTERFACE_PATTERN,
  WG_KEY_PATTERN,
  allocateTunnelIp,
  networksOverlap,
  parseCustomerNetwork,
  slugifyIdentity,
} from "./router_network.ts";

const MAX_ROUTERS_PER_SERVER = 253;

function randomHex(bytes: number): string {
  const buffer = new Uint8Array(bytes);
  crypto.getRandomValues(buffer);
  return Array.from(buffer, (b) => b.toString(16).padStart(2, "0")).join("");
}

function badRequest(message: string): ConvexError<{ message: string; code: string }> {
  return new ConvexError({ message, code: "BAD_REQUEST" });
}

async function requireIdentity(ctx: QueryCtx): Promise<void> {
  const identity = await ctx.auth.getUserIdentity();
  if (!identity) throw new ConvexError({ message: "Not authenticated", code: "UNAUTHENTICATED" });
}

const serviceValidator = v.union(
  v.object({ interface: v.string(), network: v.string() }),
  v.null(),
);

type ServiceInput = { interface: string; network: string } | null;

function validateService(label: string, service: ServiceInput, tunnelSubnet: string) {
  if (!service) return null;
  const iface = service.interface.trim();
  if (!INTERFACE_PATTERN.test(iface)) throw badRequest(`${label} interface name is not valid`);
  const network = parseCustomerNetwork(service.network);
  if (!network) throw badRequest(`${label} network must look like 10.100.0.0/16 or 10.110.0.0/24`);
  if (networksOverlap(network.cidr, tunnelSubnet)) {
    throw badRequest(`${label} network overlaps the server tunnel network`);
  }
  return { iface, network: network.cidr };
}

async function uniqueNasIdentifier(ctx: MutationCtx, name: string): Promise<string> {
  const base = slugifyIdentity(name);
  for (let i = 1; i <= 50; i++) {
    const candidate = i === 1 ? base : `${base}-${i}`;
    const existing = await ctx.db
      .query("routers")
      .withIndex("by_nas_identifier", (q) => q.eq("nasIdentifier", candidate))
      .first();
    if (!existing) return candidate;
  }
  throw new ConvexError({ message: "Choose a more unique router name", code: "CONFLICT" });
}

// ─── Admin-facing (dashboard) ────────────────────────────────────────────────

export const create = mutation({
  args: {
    name: v.string(),
    serverId: v.id("network_servers"),
    location: v.optional(v.string()),
    pppoe: serviceValidator,
    hotspot: serviceValidator,
  },
  handler: async (ctx, args): Promise<Id<"routers">> => {
    await requireIdentity(ctx);

    const name = args.name.trim();
    if (name.length < 2 || name.length > 60) throw badRequest("Router name must be 2-60 characters");

    const server = await ctx.db.get("network_servers", args.serverId);
    if (!server) throw new ConvexError({ message: "Network server not found", code: "NOT_FOUND" });
    if (!server.publicKey) {
      throw badRequest("Install the network server first. It must show as registered before routers can connect.");
    }

    const pppoe = validateService("PPPoE", args.pppoe, server.tunnelSubnet);
    const hotspot = validateService("Hotspot", args.hotspot, server.tunnelSubnet);
    if (!pppoe && !hotspot) throw badRequest("Enable PPPoE, Hotspot, or both");
    if (pppoe && hotspot && networksOverlap(pppoe.network, hotspot.network)) {
      throw badRequest("PPPoE and Hotspot networks must not overlap");
    }

    const siblings = await ctx.db
      .query("routers")
      .withIndex("by_server", (q) => q.eq("serverId", server._id))
      .take(MAX_ROUTERS_PER_SERVER + 1);
    const tunnelIp = allocateTunnelIp(server.tunnelSubnet, siblings.map((r) => r.tunnelIp));
    if (!tunnelIp) throw new ConvexError({ message: "This server has no free tunnel addresses", code: "CONFLICT" });

    return await ctx.db.insert("routers", {
      name,
      location: args.location?.trim() || undefined,
      tunnelIp: `${tunnelIp}/32`,
      serverPublicKey: server.publicKey,
      serverEndpoint: `${server.endpointHost}:${server.wireguardPort}`,
      serverTunnelIp: `${server.serverTunnelIp}/32`,
      allowedIPs: `${server.serverTunnelIp}/32`,
      radiusSecret: server.radiusSecret,
      nasIdentifier: await uniqueNasIdentifier(ctx, name),
      routerOsVersion: "v7",
      status: "unknown",
      serverId: server._id,
      onboardingToken: randomHex(32),
      pppoeInterface: pppoe?.iface,
      pppoeNetwork: pppoe?.network,
      hotspotInterface: hotspot?.iface,
      hotspotNetwork: hotspot?.network,
      createdAt: new Date().toISOString(),
    });
  },
});

/** Everything the dashboard needs to build the RouterOS onboarding script. */
export const getScriptInfo = query({
  args: { id: v.id("routers") },
  handler: async (ctx, args) => {
    await requireIdentity(ctx);
    const router = await ctx.db.get("routers", args.id);
    if (!router || !router.serverId) return null;
    const server = await ctx.db.get("network_servers", router.serverId);
    if (!server) return null;
    return {
      name: router.name,
      nasIdentifier: router.nasIdentifier,
      tunnelIp: router.tunnelIp.split("/")[0],
      tunnelPrefix: server.tunnelSubnet.split("/")[1] ?? "24",
      serverTunnelIp: server.serverTunnelIp,
      serverPublicKey: server.publicKey ?? router.serverPublicKey,
      endpointHost: server.endpointHost,
      wireguardPort: server.wireguardPort,
      radiusSecret: server.radiusSecret,
      pppoe: router.pppoeInterface && router.pppoeNetwork
        ? { interface: router.pppoeInterface, network: router.pppoeNetwork }
        : null,
      hotspot: router.hotspotInterface && router.hotspotNetwork
        ? { interface: router.hotspotInterface, network: router.hotspotNetwork }
        : null,
      onboardingToken: router.onboardingToken ?? null,
      registeredAt: router.registeredAt ?? null,
      publicKey: router.publicKey ?? null,
      // Connection verification
      peerInstalled: router.peerInstalled ?? null,
      handshakeAt: router.handshakeAt ?? null,
      lastRadiusAt: router.lastRadiusAt ?? null,
      server: {
        name: server.name,
        registeredAt: server.registeredAt,
        lastSeen: server.lastSeen,
        wireguardActive: server.wireguardActive,
        radiusActive: server.radiusActive,
      },
      siteUrl: process.env.CONVEX_SITE_URL ?? "",
    };
  },
});

/** Issues a fresh one-time token, e.g. to re-run the script after a reset. */
export const issueNewToken = mutation({
  args: { id: v.id("routers") },
  handler: async (ctx, args) => {
    await requireIdentity(ctx);
    const router = await ctx.db.get("routers", args.id);
    if (!router || !router.serverId) {
      throw new ConvexError({ message: "Router not found", code: "NOT_FOUND" });
    }
    await ctx.db.patch("routers", router._id, { onboardingToken: randomHex(32) });
    return null;
  },
});

// ─── Called by devices (via HTTP actions) ────────────────────────────────────

export type RegisterResult =
  | { ok: true; nasIdentifier: string }
  | { ok: false; status: 400 | 401 | 409; error: string };

/** Router check-in from the RouterOS script. The token works exactly once. */
export const register = internalMutation({
  args: {
    token: v.string(),
    publicKey: v.string(),
    model: v.optional(v.string()),
  },
  handler: async (ctx, args): Promise<RegisterResult> => {
    if (args.token.length < 32) return { ok: false, status: 401, error: "invalid-token" };
    const router = await ctx.db
      .query("routers")
      .withIndex("by_onboarding_token", (q) => q.eq("onboardingToken", args.token))
      .unique();
    if (!router) return { ok: false, status: 401, error: "invalid-token" };
    if (!WG_KEY_PATTERN.test(args.publicKey)) return { ok: false, status: 400, error: "invalid-key" };

    const keyOwner = await ctx.db
      .query("routers")
      .withIndex("by_public_key", (q) => q.eq("publicKey", args.publicKey))
      .first();
    if (keyOwner && keyOwner._id !== router._id) return { ok: false, status: 409, error: "key-in-use" };

    const now = new Date().toISOString();
    await ctx.db.patch("routers", router._id, {
      publicKey: args.publicKey,
      model: args.model?.slice(0, 60) || router.model,
      onboardingToken: undefined,
      registeredAt: now,
      lastSeen: now,
    });
    return { ok: true, nasIdentifier: router.nasIdentifier };
  },
});

/** WireGuard peers ("<publicKey> <tunnelIp>") a server should accept. */
export const listPeersForServer = internalQuery({
  args: { token: v.string() },
  handler: async (ctx, args): Promise<string[] | null> => {
    const server = await ctx.db
      .query("network_servers")
      .withIndex("by_registration_token", (q) => q.eq("registrationToken", args.token))
      .unique();
    if (!server) return null;
    const routers = await ctx.db
      .query("routers")
      .withIndex("by_server", (q) => q.eq("serverId", server._id))
      .take(MAX_ROUTERS_PER_SERVER);
    return routers
      .filter((r) => r.publicKey && WG_KEY_PATTERN.test(r.publicKey))
      .map((r) => `${r.publicKey} ${r.tunnelIp.split("/")[0]}`);
  },
});
