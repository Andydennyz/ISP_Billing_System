import { v, ConvexError } from "convex/values";
import {
  internalAction,
  internalMutation,
  internalQuery,
  mutation,
  query,
} from "./_generated/server";
import { internal } from "./_generated/api";
import { applyPeerHandshakes } from "./router_health.ts";
import { requireRole } from "./authorization";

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

const REMOTE_API_PATH_PATTERN = /^\/api\/v1(?:\/[A-Za-z0-9_-]+)*$/;
const MAX_REMOTE_REQUEST_BYTES = 65_536;
const MAX_REMOTE_RESPONSE_BYTES = 1_048_576;
const REMOTE_REQUEST_TIMEOUT_MS = 10_000;

function isPrivateIpv4(hostname: string): boolean {
  const octets = hostname.split(".").map(Number);
  if (octets.length !== 4 || octets.some((octet) => !Number.isInteger(octet) || octet > 255)) {
    return false;
  }

  const [first, second, third] = octets;
  return (
    first === 0 ||
    first === 10 ||
    first === 127 ||
    first >= 224 ||
    (first === 100 && second >= 64 && second <= 127) ||
    (first === 169 && second === 254) ||
    (first === 172 && second >= 16 && second <= 31) ||
    (first === 192 && (second === 0 || second === 168)) ||
    (first === 198 && (second === 18 || second === 19 || second === 51 && third === 100)) ||
    (first === 203 && second === 0 && third === 113)
  );
}

function remoteApiBaseUrl(endpointHost: string): URL {
  let url: URL;
  try {
    url = new URL(`https://${endpointHost}/`);
  } catch {
    throw new ConvexError({
      code: "FAILED_PRECONDITION",
      message: "The remote server does not have a valid HTTPS hostname",
    });
  }

  const hostname = url.hostname.toLowerCase();
  if (
    url.protocol !== "https:" ||
    url.port ||
    hostname === "localhost" ||
    hostname.endsWith(".localhost") ||
    hostname.endsWith(".local") ||
    hostname.endsWith(".internal") ||
    isPrivateIpv4(hostname)
  ) {
    throw new ConvexError({
      code: "FAILED_PRECONDITION",
      message: "Remote server requests require a public HTTPS hostname",
    });
  }
  return url;
}

async function readRemoteResponse(
  response: Response,
  controller: AbortController,
): Promise<string> {
  const declaredLength = Number(response.headers.get("content-length"));
  if (Number.isFinite(declaredLength) && declaredLength > MAX_REMOTE_RESPONSE_BYTES) {
    controller.abort();
    throw new ConvexError({
      code: "BAD_GATEWAY",
      message: "The remote server response exceeded the 1 MiB limit",
    });
  }

  if (!response.body) return "";
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let byteLength = 0;
  let text = "";
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      byteLength += value.byteLength;
      if (byteLength > MAX_REMOTE_RESPONSE_BYTES) {
        controller.abort();
        throw new ConvexError({
          code: "BAD_GATEWAY",
          message: "The remote server response exceeded the 1 MiB limit",
        });
      }
      text += decoder.decode(value, { stream: true });
    }
    return text + decoder.decode();
  } finally {
    reader.releaseLock();
  }
}

/** Parses "10.200.0.0/24" and returns the server's tunnel IP ("10.200.0.1"). */
function serverIpForSubnet(subnet: string): string {
  const match = SUBNET_PATTERN.exec(subnet);
  if (!match) throw badRequest("Tunnel subnet must look like 10.200.0.0/24");
  const octets = [match[1], match[2], match[3]].map(Number);
  if (octets.some((o) => o > 255)) throw badRequest("Tunnel subnet has an invalid address");
  return `${octets.join(".")}.1`;
}

// ─── Admin-facing (dashboard) ────────────────────────────────────────────────

/** Lists servers WITHOUT secrets (token, RADIUS secret). */
export const list = query({
  args: {},
  handler: async (ctx) => {
    await requireRole(ctx, ["operator"]);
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
    await requireRole(ctx, ["operator"]);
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
    await requireRole(ctx, ["operator"]);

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
    await requireRole(ctx, ["operator"]);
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

export const getRemoteApiTarget = internalQuery({
  args: { id: v.id("network_servers") },
  handler: async (ctx, args) => {
    const server = await ctx.db.get(args.id);
    if (!server?.registeredAt) return null;
    return {
      endpointHost: server.endpointHost,
      registrationToken: server.registrationToken,
    };
  },
});

export const requestRemoteApi = internalAction({
  args: {
    id: v.id("network_servers"),
    path: v.string(),
    method: v.union(
      v.literal("GET"),
      v.literal("POST"),
      v.literal("PUT"),
      v.literal("PATCH"),
      v.literal("DELETE"),
    ),
    query: v.optional(v.record(v.string(), v.string())),
    body: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    if (args.path.length > 2048 || !REMOTE_API_PATH_PATTERN.test(args.path)) {
      throw badRequest("Remote API paths must be under /api/v1 and contain no query string");
    }
    if (args.method === "GET" && args.body !== undefined) {
      throw badRequest("GET requests cannot include a body");
    }

    if (args.body !== undefined) {
      if (new TextEncoder().encode(args.body).byteLength > MAX_REMOTE_REQUEST_BYTES) {
        throw badRequest("Remote API request bodies are limited to 64 KiB");
      }
      try {
        JSON.parse(args.body);
      } catch {
        throw badRequest("Remote API request bodies must be valid JSON");
      }
    }

    const target = await ctx.runQuery(internal.servers.getRemoteApiTarget, {
      id: args.id,
    });
    if (!target) {
      throw new ConvexError({
        code: "NOT_FOUND",
        message: "The network server has not registered yet",
      });
    }

    const url = remoteApiBaseUrl(target.endpointHost);
    url.pathname = args.path;
    for (const [key, value] of Object.entries(args.query ?? {})) {
      url.searchParams.set(key, value);
    }
    if (url.toString().length > 8192) {
      throw badRequest("Remote API URLs are limited to 8 KiB");
    }

    const headers = new Headers({
      Accept: "application/json",
      Authorization: `Bearer ${target.registrationToken}`,
    });
    if (args.body !== undefined) headers.set("Content-Type", "application/json");

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), REMOTE_REQUEST_TIMEOUT_MS);
    try {
      let response: Response;
      try {
        response = await fetch(url, {
          method: args.method,
          headers,
          body: args.body,
          redirect: "manual",
          signal: controller.signal,
        });
      } catch {
        throw new ConvexError({
          code: "UNAVAILABLE",
          message: controller.signal.aborted
            ? "The remote server request timed out"
            : "Could not connect to the remote server",
        });
      }

      let body: string;
      try {
        body = await readRemoteResponse(response, controller);
      } catch (error) {
        if (error instanceof ConvexError) throw error;
        if (controller.signal.aborted) {
          throw new ConvexError({
            code: "UNAVAILABLE",
            message: "The remote server request timed out or exceeded its response limit",
          });
        }
        throw error;
      }

      return {
        status: response.status,
        ok: response.ok,
        contentType: response.headers.get("content-type"),
        body,
      };
    } finally {
      clearTimeout(timeout);
    }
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
