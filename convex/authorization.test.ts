import { convexTest } from "convex-test";
import { describe, expect, it, vi } from "vitest";
import { api } from "./_generated/api";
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
