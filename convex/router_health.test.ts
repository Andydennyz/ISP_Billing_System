import { convexTest } from "convex-test";
import { describe, expect, it } from "vitest";
import { internal } from "./_generated/api";
import schema from "./schema";
import { modules } from "./test.setup";
import { computeRouterHealthPatch } from "./router_health";

const KEY = `${"R".repeat(43)}=`;
const NOW = Date.parse("2026-12-21T12:00:00Z");

describe("computeRouterHealthPatch", () => {
  const base = { publicKey: KEY, status: "unknown" as const };

  it("ignores routers that have not registered a key", () => {
    expect(computeRouterHealthPatch({ status: "unknown" }, new Map([[KEY, 10]]), NOW)).toBeNull();
  });

  it("marks a fresh handshake online", () => {
    const patch = computeRouterHealthPatch(base, new Map([[KEY, 30]]), NOW);
    expect(patch).toMatchObject({ peerInstalled: true, status: "online", handshakeAt: "2026-12-21T11:59:30.000Z" });
  });

  it("keeps a never-handshaken peer as installed but not online", () => {
    const patch = computeRouterHealthPatch(base, new Map([[KEY, -1]]), NOW);
    expect(patch).toEqual({ peerInstalled: true });
  });

  it("marks a stale tunnel offline and a missing peer as not installed", () => {
    const previous = { ...base, status: "online" as const, peerInstalled: true, handshakeAt: "2026-12-21T11:00:00.000Z" };
    expect(computeRouterHealthPatch(previous, new Map([[KEY, 3600]]), NOW)).toEqual({ status: "offline" });
    expect(computeRouterHealthPatch(previous, new Map(), NOW)).toEqual({ peerInstalled: false, status: "offline" });
  });

  it("skips writes when only a few seconds of jitter changed", () => {
    const steady = {
      ...base,
      status: "online" as const,
      peerInstalled: true,
      handshakeAt: "2026-12-21T11:59:28.000Z",
      lastSeen: "2026-12-21T11:59:00.000Z",
    };
    // lastSeen still refreshes while online, but handshakeAt and status do not
    expect(computeRouterHealthPatch(steady, new Map([[KEY, 30]]), NOW)).toEqual({ lastSeen: "2026-12-21T12:00:00.000Z" });
  });
});

describe("server heartbeat", () => {
  it("updates only routers belonging to the reporting server", async () => {
    const t = convexTest(schema, modules);
    const { mine, other } = await t.run(async (ctx) => {
      const server = (token: string) =>
        ctx.db.insert("network_servers", {
          name: token,
          endpointHost: "vpn.example.com",
          wireguardPort: 51820,
          tunnelSubnet: "10.200.0.0/24",
          serverTunnelIp: "10.200.0.1",
          radiusSecret: "x".repeat(32),
          registrationToken: token.repeat(64),
          createdAt: new Date().toISOString(),
        });
      const router = async (serverId: Awaited<ReturnType<typeof server>>, nas: string) =>
        ctx.db.insert("routers", {
          name: nas,
          publicKey: KEY,
          tunnelIp: "10.200.0.2/32",
          serverPublicKey: KEY,
          serverEndpoint: "vpn.example.com:51820",
          serverTunnelIp: "10.200.0.1/32",
          allowedIPs: "10.200.0.1/32",
          radiusSecret: "x",
          nasIdentifier: nas,
          status: "unknown",
          serverId,
          registeredAt: new Date().toISOString(),
          createdAt: new Date().toISOString(),
        });
      return { mine: await router(await server("a"), "mine"), other: await router(await server("b"), "other") };
    });

    const accepted = await t.mutation(internal.servers.heartbeat, {
      token: "a".repeat(64),
      wireguardActive: true,
      radiusActive: true,
      peerCount: 1,
      connectedPeers: 1,
      handshakes: [{ key: KEY, ageSeconds: 20 }],
    });
    expect(accepted).toBe(true);

    const [a, b] = await t.run(async (ctx) => [await ctx.db.get(mine), await ctx.db.get(other)]);
    expect(a).toMatchObject({ status: "online", peerInstalled: true });
    expect(b?.status).toBe("unknown");
    expect(b?.peerInstalled).toBeUndefined();
  });
});
