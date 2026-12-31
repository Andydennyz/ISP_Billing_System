import { convexTest } from "convex-test";
import { describe, expect, it } from "vitest";
import { api } from "./_generated/api";
import schema from "./schema";
import { modules } from "./test.setup";

const CUSTOMER_A = "test|customer-a";
const CUSTOMER_B = "test|customer-b";
const ADMIN = "test|portal-admin";

async function addSubscriber(
  t: ReturnType<typeof convexTest>,
  name: string,
  phone: string,
) {
  return await t.run((ctx) =>
    ctx.db.insert("subscribers", {
      name,
      phone,
      status: "active",
      connectionType: "pppoe",
      monthlyFee: 1500,
      balance: 0,
      isOnline: false,
      pppoeUsername: `${name}-secret-user`,
      pppoePassword: `${name}-secret-password`,
      createdAt: new Date().toISOString(),
    }),
  );
}

describe("subscriber client portal", () => {
  it("scopes portal data to its linked subscriber and omits network credentials", async () => {
    const t = convexTest(schema, modules);
    const subscriberA = await addSubscriber(t, "Subscriber A", "+254700000001");
    const subscriberB = await addSubscriber(t, "Subscriber B", "+254700000002");
    await t.run(async (ctx) => {
      await ctx.db.insert("users", {
        tokenIdentifier: CUSTOMER_A,
        name: "Customer A",
        subscriberId: subscriberA,
      });
      await ctx.db.insert("users", {
        tokenIdentifier: CUSTOMER_B,
        name: "Customer B",
        subscriberId: subscriberB,
      });
      await ctx.db.insert("invoices", {
        subscriberId: subscriberA,
        amount: 1500,
        status: "pending",
        dueDate: "2027-01-10",
        description: "January service",
        invoiceNumber: "INV-A",
        createdAt: "2027-01-01T00:00:00.000Z",
      });
      await ctx.db.insert("invoices", {
        subscriberId: subscriberB,
        amount: 900,
        status: "pending",
        dueDate: "2027-01-10",
        description: "Private invoice",
        invoiceNumber: "INV-B",
        createdAt: "2027-01-01T00:00:00.000Z",
      });
      await ctx.db.insert("router_sessions", {
        subscriberId: subscriberA,
        username: "private-pppoe-name",
        nasIdentifier: "router-1",
        sessionId: "session-a",
        startTime: "2027-01-01T00:00:00.000Z",
        status: "stopped",
        connectionType: "pppoe",
        createdAt: "2027-01-01T00:00:00.000Z",
      });
    });

    const customer = t.withIdentity({ tokenIdentifier: CUSTOMER_A });
    const dashboard = await customer.query(api.portal.getDashboard, {});
    expect(dashboard?.invoices.map((invoice) => invoice.invoiceNumber)).toEqual(
      ["INV-A"],
    );
    expect(dashboard?.subscriber).not.toHaveProperty("pppoeUsername");
    expect(dashboard?.subscriber).not.toHaveProperty("pppoePassword");
    expect(dashboard?.sessions[0]).not.toHaveProperty("username");

    await customer.mutation(api.portal.createTicket, {
      title: "Connection drops",
      description: "The connection disconnects several times a day.",
      category: "connectivity",
    });
    const tickets = await t.run((ctx) => ctx.db.query("tickets").collect());
    expect(tickets).toHaveLength(1);
    expect(tickets[0]).toMatchObject({
      subscriberId: subscriberA,
      status: "open",
      priority: "medium",
    });
  });

  it("requires a subscriber link for changes and lets admins link only one account", async () => {
    const t = convexTest(schema, modules);
    const subscriberId = await addSubscriber(t, "Link Target", "+254700000003");
    const firstUserId = await t.run((ctx) =>
      ctx.db.insert("users", {
        tokenIdentifier: CUSTOMER_A,
        name: "First customer",
      }),
    );
    const secondUserId = await t.run((ctx) =>
      ctx.db.insert("users", {
        tokenIdentifier: CUSTOMER_B,
        name: "Second customer",
      }),
    );
    await t.run((ctx) =>
      ctx.db.insert("users", {
        tokenIdentifier: ADMIN,
        role: "admin",
        name: "Administrator",
      }),
    );

    const unlinked = t.withIdentity({ tokenIdentifier: CUSTOMER_A });
    expect(await unlinked.query(api.portal.getDashboard, {})).toBeNull();
    await expect(
      unlinked.mutation(api.portal.updateContactDetails, {
        phone: "+254700000004",
      }),
    ).rejects.toThrow(/not linked to a subscriber/);

    const admin = t.withIdentity({ tokenIdentifier: ADMIN });
    const candidates = await admin.query(
      api.users.searchSubscribersForPortalLink,
      { userId: firstUserId, search: "Link Target" },
    );
    expect(candidates.map((candidate) => candidate._id)).toContain(
      subscriberId,
    );
    await admin.mutation(api.users.setSubscriberPortalLink, {
      userId: firstUserId,
      subscriberId,
    });
    await expect(
      admin.mutation(api.users.setSubscriberPortalLink, {
        userId: secondUserId,
        subscriberId,
      }),
    ).rejects.toThrow(/already linked/);

    const users = await admin.query(api.users.listUsers, {});
    expect(
      users.find((user) => user._id === firstUserId)?.linkedSubscriber?.name,
    ).toBe("Link Target");
    expect(
      users.find((user) => user._id === secondUserId)?.subscriberId,
    ).toBeUndefined();
  });

  it("updates only the linked subscriber contact record", async () => {
    const t = convexTest(schema, modules);
    const subscriberA = await addSubscriber(t, "Contact A", "+254700000005");
    const subscriberB = await addSubscriber(t, "Contact B", "+254700000006");
    await t.run(async (ctx) => {
      await ctx.db.insert("users", {
        tokenIdentifier: CUSTOMER_A,
        subscriberId: subscriberA,
      });
      await ctx.db.insert("users", {
        tokenIdentifier: CUSTOMER_B,
        subscriberId: subscriberB,
      });
    });

    const customer = t.withIdentity({ tokenIdentifier: CUSTOMER_A });
    await customer.mutation(api.portal.updateContactDetails, {
      phone: "0712345678",
      email: "customer@example.test",
      address: "New service address",
    });

    const [updated, untouched] = await t.run(async (ctx) => [
      await ctx.db.get(subscriberA),
      await ctx.db.get(subscriberB),
    ]);
    expect(updated).toMatchObject({
      phone: "0712345678",
      email: "customer@example.test",
      address: "New service address",
    });
    expect(untouched?.phone).toBe("+254700000006");
  });
});
