import { convexTest } from "convex-test";
import { describe, expect, it, vi } from "vitest";
import { api, internal } from "./_generated/api";
import schema from "./schema";
import { modules } from "./test.setup";

const SUPPORT_ID = "test|support";
const FINANCE_ID = "test|finance";
const OPERATOR_ID = "test|operator";

async function addUser(
  t: ReturnType<typeof convexTest>,
  tokenIdentifier: string,
  role: "support" | "finance" | "operator" | "admin",
) {
  await t.run((ctx) =>
    ctx.db.insert("users", {
      tokenIdentifier,
      role,
      name: role,
    }),
  );
}

describe("server-side role enforcement", () => {
  it("allows support to manage tickets but denies finance", async () => {
    const t = convexTest(schema, modules);
    await addUser(t, SUPPORT_ID, "support");
    await addUser(t, FINANCE_ID, "finance");

    const support = t.withIdentity({ tokenIdentifier: SUPPORT_ID });
    const finance = t.withIdentity({ tokenIdentifier: FINANCE_ID });

    await support.mutation(api.tickets.create, {
      title: "Connection issue",
      description: "Subscriber is offline",
      status: "open",
      priority: "medium",
      category: "connectivity",
    });

    await expect(
      finance.mutation(api.tickets.create, {
        title: "Unauthorized",
        description: "Should not be created",
        status: "open",
        priority: "low",
        category: "other",
      }),
    ).rejects.toThrow(/Insufficient permissions/);

    expect(await t.run((ctx) => ctx.db.query("tickets").collect())).toHaveLength(1);
  });

  it("allows operators to manage infrastructure and denies support", async () => {
    const t = convexTest(schema, modules);
    await addUser(t, OPERATOR_ID, "operator");
    await addUser(t, SUPPORT_ID, "support");

    const operator = t.withIdentity({ tokenIdentifier: OPERATOR_ID });
    const support = t.withIdentity({ tokenIdentifier: SUPPORT_ID });
    const device = {
      name: "Edge router",
      type: "router" as const,
      ipAddress: "192.0.2.1",
      status: "online" as const,
    };

    await operator.mutation(api.network.create, device);
    await expect(support.mutation(api.network.create, device)).rejects.toThrow(
      /Insufficient permissions/,
    );

    expect(await t.run((ctx) => ctx.db.query("network_devices").collect())).toHaveLength(1);
  });

  it("keeps subscriber billing fields within finance permissions", async () => {
    const t = convexTest(schema, modules);
    await addUser(t, SUPPORT_ID, "support");
    await addUser(t, FINANCE_ID, "finance");
    const subscriberId = await t.run((ctx) =>
      ctx.db.insert("subscribers", {
        name: "Test subscriber",
        phone: "+254700000000",
        status: "active",
        connectionType: "pppoe",
        monthlyFee: 1500,
        balance: 0,
        isOnline: false,
        createdAt: new Date().toISOString(),
      }),
    );

    const support = t.withIdentity({ tokenIdentifier: SUPPORT_ID });
    const finance = t.withIdentity({ tokenIdentifier: FINANCE_ID });
    await expect(
      support.mutation(api.subscribers.update, { id: subscriberId, balance: 500 }),
    ).rejects.toThrow(/Insufficient permissions/);
    await finance.mutation(api.subscribers.update, { id: subscriberId, balance: 500 });

    expect((await t.run((ctx) => ctx.db.get(subscriberId)))?.balance).toBe(500);
  });

  it("does not allow support to create a subscriber with an opening balance", async () => {
    const t = convexTest(schema, modules);
    await addUser(t, SUPPORT_ID, "support");
    const support = t.withIdentity({ tokenIdentifier: SUPPORT_ID });

    await expect(
      support.mutation(api.subscribers.create, {
        name: "Test subscriber",
        phone: "+254700000000",
        status: "active",
        connectionType: "pppoe",
        monthlyFee: 1500,
        balance: 100,
      }),
    ).rejects.toThrow(/Opening subscriber balance must be zero/);
  });

  it("authenticates subscriber queries and excludes PPPoE credentials from responses", async () => {
    const t = convexTest(schema, modules);
    await addUser(t, SUPPORT_ID, "support");
    const subscriberId = await t.run((ctx) =>
      ctx.db.insert("subscribers", {
        name: "Credential test",
        phone: "+254700000000",
        status: "active",
        connectionType: "pppoe",
        monthlyFee: 1500,
        balance: 0,
        isOnline: false,
        pppoeUsername: "secret-user",
        pppoePassword: "secret-password",
        createdAt: new Date().toISOString(),
      }),
    );

    await expect(
      t.query(api.subscribers.getById, { id: subscriberId }),
    ).rejects.toThrow(/Not authenticated/);

    const support = t.withIdentity({ tokenIdentifier: SUPPORT_ID });
    const result = await support.query(api.subscribers.getById, { id: subscriberId });
    expect(result).not.toHaveProperty("pppoeUsername");
    expect(result).not.toHaveProperty("pppoePassword");

    const page = await support.query(api.subscribers.list, {
      paginationOpts: { numItems: 10, cursor: null },
    });
    expect(page.page[0]).not.toHaveProperty("pppoeUsername");
    expect(page.page[0]).not.toHaveProperty("pppoePassword");
  });

  it("encrypts credentials on update and exposes plaintext only to internal RADIUS lookup", async () => {
    const t = convexTest(schema, modules);
    await addUser(t, OPERATOR_ID, "operator");
    await addUser(t, SUPPORT_ID, "support");
    const subscriberId = await t.run((ctx) =>
      ctx.db.insert("subscribers", {
        name: "Credential test",
        phone: "+254700000000",
        status: "active",
        connectionType: "pppoe",
        monthlyFee: 1500,
        balance: 0,
        isOnline: false,
        createdAt: new Date().toISOString(),
      }),
    );
    vi.stubEnv("PPPOE_CREDENTIAL_KEY", "test-key-that-is-at-least-32-chars");

    const operator = t.withIdentity({ tokenIdentifier: OPERATOR_ID });
    await operator.mutation(api.subscribers.setPppoeCredentials, {
      id: subscriberId,
      username: "radius-user",
      password: "network-password",
    });

    const stored = await t.run((ctx) => ctx.db.get(subscriberId));
    expect(stored?.pppoePassword).toMatch(/^enc:v1:/);
    expect(stored?.pppoePassword).not.toContain("network-password");
    const authLookup = await t.query(internal.radius_helpers.findSubscriberByUsername, {
      username: "radius-user",
      includeCredential: true,
    });
    expect(authLookup).toMatchObject({ pppoePassword: "network-password" });
    expect(
      await t.query(internal.radius_helpers.findSubscriberByUsername, {
        username: "+254700000000",
        includeCredential: true,
      }),
    ).toBeNull();
    const support = t.withIdentity({ tokenIdentifier: SUPPORT_ID });
    const publicRecord = await support.query(api.subscribers.getById, { id: subscriberId });
    expect(publicRecord).not.toHaveProperty("pppoePassword");
  });

  it("redacts historical credentials from RADIUS log queries and storage migration", async () => {
    const t = convexTest(schema, modules);
    await addUser(t, OPERATOR_ID, "operator");
    await addUser(t, SUPPORT_ID, "admin");
    const logId = await t.run((ctx) =>
      ctx.db.insert("radius_logs", {
        type: "authenticate",
        username: "radius-user",
        responseCode: "accept",
        requestAttrs: '{"User-Password":"old-request-password"}',
        responseAttrs: '{"Cleartext-Password":"old-response-password","reply":"ok"}',
        createdAt: new Date().toISOString(),
      }),
    );

    const operator = t.withIdentity({ tokenIdentifier: OPERATOR_ID });
    const logs = await operator.query(api.radius.listLogs, {
      paginationOpts: { numItems: 10, cursor: null },
    });
    expect(logs.page[0].requestAttrs).not.toContain("old-request-password");
    expect(logs.page[0].responseAttrs).not.toContain("old-response-password");

    const admin = t.withIdentity({ tokenIdentifier: SUPPORT_ID });
    await admin.mutation(api.radius.redactLegacyCredentialLogs, {
      paginationOpts: { numItems: 10, cursor: null },
    });
    const storedLog = await t.run((ctx) => ctx.db.get(logId));
    expect(storedLog?.requestAttrs).not.toContain("old-request-password");
    expect(storedLog?.responseAttrs).not.toContain("old-response-password");
  });

  it("scopes internal RADIUS lookups to the authenticated server and its NAS", async () => {
    const t = convexTest(schema, modules);
    const { serverId, otherServerId } = await t.run(async (ctx) => {
      const createServer = (token: string) =>
        ctx.db.insert("network_servers", {
          name: token,
          endpointHost: "radius.example.com",
          wireguardPort: 51820,
          tunnelSubnet: "10.200.0.0/24",
          serverTunnelIp: "10.200.0.1",
          radiusSecret: "secret",
          registrationToken: token,
          createdAt: new Date().toISOString(),
        });
      const serverId = await createServer("server-a");
      const otherServerId = await createServer("server-b");
      await ctx.db.insert("routers", {
        name: "Router A",
        tunnelIp: "10.200.0.2/32",
        serverPublicKey: "server-key",
        serverEndpoint: "radius.example.com:51820",
        serverTunnelIp: "10.200.0.1/32",
        allowedIPs: "10.200.0.1/32",
        radiusSecret: "secret",
        nasIdentifier: "router-a",
        status: "unknown",
        serverId,
        createdAt: new Date().toISOString(),
      });
      return { serverId, otherServerId };
    });

    expect(
      await t.query(internal.radius_helpers.findRouterByNas, {
        serverId,
        nasIdentifier: "router-a",
      }),
    ).not.toBeNull();
    expect(
      await t.query(internal.radius_helpers.findRouterByNas, {
        serverId: otherServerId,
        nasIdentifier: "router-a",
      }),
    ).toBeNull();
  });

  it("fails closed when legacy records share a PPPoE username", async () => {
    const t = convexTest(schema, modules);
    await t.run(async (ctx) => {
      const insertSubscriber = (name: string) =>
        ctx.db.insert("subscribers", {
          name,
          phone: `+25470000000${name.length}`,
          status: "active" as const,
          connectionType: "pppoe" as const,
          monthlyFee: 1500,
          balance: 0,
          isOnline: false,
          pppoeUsername: "duplicate-radius-user",
          pppoePassword: "password",
          createdAt: new Date().toISOString(),
        });
      await insertSubscriber("Subscriber One");
      await insertSubscriber("Subscriber Two");
    });

    await expect(
      t.query(internal.radius_helpers.findSubscriberByUsername, {
        username: "duplicate-radius-user",
        includeCredential: true,
      }),
    ).resolves.toBeNull();
  });

  it("bootstraps only the configured identity and only before an admin exists", async () => {
    const t = convexTest(schema, modules);
    const configured = t.withIdentity({ tokenIdentifier: SUPPORT_ID });
    const other = t.withIdentity({ tokenIdentifier: FINANCE_ID });
    vi.stubEnv("INITIAL_ADMIN_TOKEN_IDENTIFIER", SUPPORT_ID);

    try {
      await configured.mutation(api.users.updateCurrentUser, {});
      await other.mutation(api.users.updateCurrentUser, {});
      const users = await t.run((ctx) => ctx.db.query("users").collect());

      expect(users.find((user) => user.tokenIdentifier === SUPPORT_ID)?.role).toBe("admin");
      expect(users.find((user) => user.tokenIdentifier === FINANCE_ID)?.role).toBeUndefined();
    } finally {
      vi.unstubAllEnvs();
    }
  });
});
