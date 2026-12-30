import { v, ConvexError } from "convex/values";
import { internalMutation, internalQuery, mutation, query } from "./_generated/server";
import { applyPeerHandshakes } from "./router_health.ts";

const SUBNET_PATTERN = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.0\/24$/;
const HOST_PATTERN = /^[A-Za-z0-9]([A-Za-z0-9.-]*[A-Za-z0-9])?$/;
const WG_KEY_PATTERN = /^[A-Za-z0-9+/]{43}=$/;

function randomHex(bytes: number): string {
  const buffer = new Uint8Array(bytes);
  crypto.getRandomValues(buffer);
  return Array.from(buffer, (b) => b.toString(16).padStart(2, "0")).join("");
}

function badRequest(message: string): ConvexError<{ message: string; code: string }> {
  return new ConvexError({ message, code: "BAD_REQUEST" });
}

/** Parses "10.200.0.0/24" and returns the server's tunnel IP ("10.200.0.1"). */
function serverIpForSubnet(subnet: string): string {
  const match = SUBNET_PATTERN.exec(subnet);
  if (!match) throw badRequest("Tunnel subnet must look like 10.200.0.0/24");
  const octets = [match[1], match[2], match[3]].map(Number);
  if (octets.some((o) => o > 255)) throw badRequest("Tunnel subnet has an invalid address");
  return `${octets.join(".")}.1`;
}

async function requireIdentity(ctx: { auth: { getUserIdentity: () => Promise<unknown> } }): Promise<void> {
  const identity = await ctx.auth.getUserIdentity();
  if (!identity) throw new ConvexError({ message: "Not authenticated", code: "UNAUTHENTICATED" });
}

// ─── Admin-facing (dashboard) ────────────────────────────────────────────────

/** Lists servers WITHOUT secrets (token, RADIUS secret). */
export const list = query({
  args: {},
  handler: async (ctx) => {
    await requireIdentity(ctx);
    const servers = await ctx.db.query("network_servers").order("desc").take(50);
    return servers.map((s) => ({
      _id: s._id,
      name: s.name,
      endpointHost: s.endpointHost,
      wireguardPort: s.wireguardPort,
      tunnelSubnet: s.tunnelSubnet,
      serverTunnelIp: s.serverTunnelIp,
      publicKey: s.publicKey,
      hostname: s.hostname,
      registeredAt: s.registeredAt,
      lastSeen: s.lastSeen,
      wireguardActive: s.wireguardActive,
      radiusActive: s.radiusActive,
      peerCount: s.peerCount,
      connectedPeers: s.connectedPeers,
      createdAt: s.createdAt,
    }));
  },
});

/** Full server record (including secrets) used to build the install script. */
export const getInstallInfo = query({
  args: { id: v.id("network_servers") },
  handler: async (ctx, args) => {
    await requireIdentity(ctx);
    const server = await ctx.db.get(args.id);
    if (!server) return null;
    return {
      ...server,
      siteUrl: process.env.CONVEX_SITE_URL ?? "",
    };
  },
});

export const create = mutation({
  args: {
    name: v.string(),
    endpointHost: v.string(),
    wireguardPort: v.number(),
    tunnelSubnet: v.string(),
  },
  handler: async (ctx, args) => {
    await requireIdentity(ctx);

    const name = args.name.trim();
    const endpointHost = args.endpointHost.trim();
    if (name.length < 2) throw badRequest("Server name is required");
    if (!HOST_PATTERN.test(endpointHost)) throw badRequest("Enter a valid public IP address or domain");
    if (!Number.isInteger(args.wireguardPort) || args.wireguardPort < 1 || args.wireguardPort > 65535) {
      throw badRequest("WireGuard port must be between 1 and 65535");
    }
    const serverTunnelIp = serverIpForSubnet(args.tunnelSubnet.trim());

    return await ctx.db.insert("network_servers", {
      name,
      endpointHost,
      wireguardPort: args.wireguardPort,
      tunnelSubnet: args.tunnelSubnet.trim(),
      serverTunnelIp,
      radiusSecret: randomHex(16),
      registrationToken: randomHex(32),
      createdAt: new Date().toISOString(),
    });
  },
});

export const remove = mutation({
  args: { id: v.id("network_servers") },
  handler: async (ctx, args) => {
    await requireIdentity(ctx);
    const attached = await ctx.db
      .query("routers")
      .withIndex("by_server", (q) => q.eq("serverId", args.id))
      .first();
    if (attached) {
      throw new ConvexError({ message: "Delete the routers connected to this server first", code: "CONFLICT" });
    }
    await ctx.db.delete(args.id);
  },
});

// ─── Called by the server itself (via HTTP actions) ──────────────────────────

export const findByToken = internalQuery({
  args: { token: v.string() },
  handler: async (ctx, args) => {
    const server = await ctx.db
      .query("network_servers")
      .withIndex("by_registration_token", (q) => q.eq("registrationToken", args.token))
      .unique();
    return server ? server._id : null;
  },
});

export const register = internalMutation({
  args: {
    token: v.string(),
    publicKey: v.string(),
    hostname: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const server = await ctx.db
      .query("network_servers")
      .withIndex("by_registration_token", (q) => q.eq("registrationToken", args.token))
      .unique();
    if (!server) return null;
    if (!WG_KEY_PATTERN.test(args.publicKey)) throw badRequest("Invalid WireGuard public key");

    const now = new Date().toISOString();
    await ctx.db.patch(server._id, {
      publicKey: args.publicKey,
      hostname: args.hostname?.slice(0, 100),
      registeredAt: server.registeredAt ?? now,
      lastSeen: now,
    });
    return {
      name: server.name,
      tunnelSubnet: server.tunnelSubnet,
      serverTunnelIp: server.serverTunnelIp,
    };
  },
});

export const heartbeat = internalMutation({
  args: {
    token: v.string(),
    wireguardActive: v.boolean(),
    radiusActive: v.boolean(),
    peerCount: v.number(),
    connectedPeers: v.number(),
    // Sent by agents installed after connection verification shipped
    handshakes: v.optional(v.array(v.object({ key: v.string(), ageSeconds: v.number() }))),
  },
  handler: async (ctx, args) => {
    const server = await ctx.db
      .query("network_servers")
      .withIndex("by_registration_token", (q) => q.eq("registrationToken", args.token))
      .unique();
    if (!server) return false;

    await ctx.db.patch(server._id, {
      lastSeen: new Date().toISOString(),
      wireguardActive: args.wireguardActive,
      radiusActive: args.radiusActive,
      peerCount: args.peerCount,
      connectedPeers: args.connectedPeers,
    });
    if (args.handshakes) await applyPeerHandshakes(ctx, server._id, args.handshakes);
    return true;
  },
});
