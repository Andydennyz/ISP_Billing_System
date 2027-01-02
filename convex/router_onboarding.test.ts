import { convexTest } from "convex-test";
import { describe, expect, it } from "vitest";
import { api, internal } from "./_generated/api";
import schema from "./schema";
import { modules } from "./test.setup";

const SERVER_KEY = `${"S".repeat(43)}=`;
const ROUTER_KEY = `${"R".repeat(43)}=`;

async function setup(registered = true) {
  const t = convexTest(schema, modules);
  const adminTokenIdentifier = "test|admin";
  await t.run((ctx) =>
    ctx.db.insert("users", {
      tokenIdentifier: adminTokenIdentifier,
      name: "Admin",
      role: "admin",
    }),
  );
  const serverId = await t.run((ctx) =>
    ctx.db.insert("network_servers", {
      name: "Core",
      endpointHost: "vpn.example.com",
      wireguardPort: 51820,
      tunnelSubnet: "10.200.0.0/24",
      serverTunnelIp: "10.200.0.1",
      radiusSecret: "a".repeat(32),
      registrationToken: "s".repeat(64),
      publicKey: registered ? SERVER_KEY : undefined,
      createdAt: new Date().toISOString(),
    }),
  );
  return { t, serverId, admin: t.withIdentity({ tokenIdentifier: adminTokenIdentifier }) };
}

const PPPOE = { interface: "ether2", network: "10.100.0.0/16" };

describe("router onboarding", () => {
  it("rejects signed-out callers", async () => {
    const { t, serverId } = await setup();
    await expect(
      t.mutation(api.router_onboarding.create, { name: "Tower", serverId, pppoe: PPPOE, hotspot: null }),
    ).rejects.toThrow();
  });

  it("blocks routers on a server that has not registered", async () => {
    const { admin, serverId } = await setup(false);
    await expect(
      admin.mutation(api.router_onboarding.create, { name: "Tower", serverId, pppoe: PPPOE, hotspot: null }),
    ).rejects.toThrow(/Install the network server/);
  });

  it("rejects overlapping or tunnel-clashing networks", async () => {
    const { admin, serverId } = await setup();
    await expect(
      admin.mutation(api.router_onboarding.create, {
        name: "Tower",
        serverId,
        pppoe: PPPOE,
        hotspot: { interface: "ether3", network: "10.100.4.0/24" },
      }),
    ).rejects.toThrow(/must not overlap/);
    await expect(
      admin.mutation(api.router_onboarding.create, {
        name: "Tower",
        serverId,
        pppoe: { interface: "ether2", network: "10.200.0.0/24" },
        hotspot: null,
      }),
    ).rejects.toThrow(/tunnel network/);
  });

  it("assigns unique tunnel IPs and identities", async () => {
    const { t, admin, serverId } = await setup();
    const a = await admin.mutation(api.router_onboarding.create, { name: "Tower", serverId, pppoe: PPPOE, hotspot: null });
    const b = await admin.mutation(api.router_onboarding.create, { name: "Tower", serverId, pppoe: PPPOE, hotspot: null });
    const [ra, rb] = await t.run(async (ctx) => [await ctx.db.get(a), await ctx.db.get(b)]);
    expect(ra?.tunnelIp).toBe("10.200.0.2/32");
    expect(rb?.tunnelIp).toBe("10.200.0.3/32");
    expect(ra?.nasIdentifier).toBe("tower");
    expect(rb?.nasIdentifier).toBe("tower-2");
  });

  it("accepts the token exactly once and exposes the peer to the server", async () => {
    const { t, admin, serverId } = await setup();
    const id = await admin.mutation(api.router_onboarding.create, { name: "Tower", serverId, pppoe: PPPOE, hotspot: null });
    const token = (await t.run((ctx) => ctx.db.get(id)))?.onboardingToken ?? "";

    const first = await t.mutation(internal.router_onboarding.register, { token, publicKey: ROUTER_KEY, model: "hEX" });
    expect(first).toEqual({ ok: true, nasIdentifier: "tower" });

    const second = await t.mutation(internal.router_onboarding.register, { token, publicKey: ROUTER_KEY });
    expect(second).toMatchObject({ ok: false, status: 401 });

    const peers = await t.query(internal.router_onboarding.listPeersForServer, { token: "s".repeat(64) });
    expect(peers).toEqual([`${ROUTER_KEY} 10.200.0.2`]);
    expect(await t.query(internal.router_onboarding.listPeersForServer, { token: "wrong" })).toBeNull();
  });

  it("issues a fresh setup token before registration", async () => {
    const { t, admin, serverId } = await setup();
    const id = await admin.mutation(api.router_onboarding.create, { name: "Tower", serverId, pppoe: PPPOE, hotspot: null });
    const oldToken = (await t.run((ctx) => ctx.db.get(id)))?.onboardingToken ?? "";

    const issuedToken = await admin.mutation(api.router_onboarding.issueNewToken, { id });
    const newToken = (await t.run((ctx) => ctx.db.get(id)))?.onboardingToken ?? "";

    expect(newToken).not.toBe(oldToken);
    expect(issuedToken).toBe(newToken);
    expect(await t.mutation(internal.router_onboarding.register, { token: oldToken, publicKey: ROUTER_KEY }))
      .toMatchObject({ ok: false, status: 401 });
    expect(await t.mutation(internal.router_onboarding.register, { token: newToken, publicKey: ROUTER_KEY }))
      .toEqual({ ok: true, nasIdentifier: "tower" });
  });

  it("rejects invalid keys and keys owned by another router", async () => {
    const { t, admin, serverId } = await setup();
    const a = await admin.mutation(api.router_onboarding.create, { name: "Alpha", serverId, pppoe: PPPOE, hotspot: null });
    const b = await admin.mutation(api.router_onboarding.create, { name: "Bravo", serverId, pppoe: PPPOE, hotspot: null });
    const tokenOf = async (rid: typeof a) => (await t.run((ctx) => ctx.db.get(rid)))?.onboardingToken ?? "";

    const bad = await t.mutation(internal.router_onboarding.register, { token: await tokenOf(a), publicKey: "nope" });
    expect(bad).toMatchObject({ ok: false, status: 400 });

    await t.mutation(internal.router_onboarding.register, { token: await tokenOf(a), publicKey: ROUTER_KEY });
    const clash = await t.mutation(internal.router_onboarding.register, { token: await tokenOf(b), publicKey: ROUTER_KEY });
    expect(clash).toMatchObject({ ok: false, status: 409 });
  });
});
