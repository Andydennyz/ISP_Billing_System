import { convexTest } from "convex-test";
import { describe, expect, it } from "vitest";
import { api } from "./_generated/api";
import schema from "./schema";
import { modules } from "./test.setup";

const OPERATOR_ID = "test|operator";
const SUPPORT_ID = "test|support";
const FINANCE_ID = "test|finance";

async function addUser(
  t: ReturnType<typeof convexTest>,
  tokenIdentifier: string,
  role: "operator" | "support" | "finance",
) {
  await t.run((ctx) =>
    ctx.db.insert("users", {
      tokenIdentifier,
      role,
      name: role,
    }),
  );
}

async function addSubscriber(
  t: ReturnType<typeof convexTest>,
  name: string,
  status: "active" | "suspended",
  connectionType: "pppoe" | "hotspot",
) {
  return await t.run((ctx) =>
    ctx.db.insert("subscribers", {
      name,
      phone: "+254700000000",
      status,
      connectionType,
      monthlyFee: 1500,
      balance: 0,
      isOnline: false,
      createdAt: new Date().toISOString(),
    }),
  );
}

describe("indexed and complete list pagination", () => {
  it("counts package subscribers from indexed records", async () => {
    const t = convexTest(schema, modules);
    await addUser(t, OPERATOR_ID, "operator");
    const { firstPackageId, secondPackageId } = await t.run(async (ctx) => {
      const createPackage = (name: string) =>
        ctx.db.insert("packages", {
          name,
          speed: "20 Mbps",
          price: 1500,
          type: "pppoe" as const,
          isActive: true,
          downloadSpeed: 20,
          uploadSpeed: 10,
          createdAt: new Date().toISOString(),
        });
      const firstPackageId = await createPackage("First package");
      const secondPackageId = await createPackage("Second package");
      for (const name of ["One", "Two"]) {
        await ctx.db.insert("subscribers", {
          name,
          phone: "+254700000000",
          status: "active",
          connectionType: "pppoe",
          packageId: firstPackageId,
          monthlyFee: 1500,
          balance: 0,
          isOnline: false,
          createdAt: new Date().toISOString(),
        });
      }
      await ctx.db.insert("subscribers", {
        name: "Three",
        phone: "+254700000000",
        status: "active",
        connectionType: "pppoe",
        packageId: secondPackageId,
        monthlyFee: 1500,
        balance: 0,
        isOnline: false,
        createdAt: new Date().toISOString(),
      });
      return { firstPackageId, secondPackageId };
    });

    const operator = t.withIdentity({ tokenIdentifier: OPERATOR_ID });
    const packages = await operator.query(api.packages.list, {
      paginationOpts: { numItems: 10, cursor: null },
    });
    expect(packages.page).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ _id: firstPackageId, subscriberCount: 2 }),
        expect.objectContaining({ _id: secondPackageId, subscriberCount: 1 }),
      ]),
    );
    await expect(
      operator.query(api.packages.getById, { id: firstPackageId }),
    ).resolves.toMatchObject({
      subscriberCount: 2,
    });
  });

  it("applies subscriber filters before pagination and returns complete search pages", async () => {
    const t = convexTest(schema, modules);
    await addUser(t, SUPPORT_ID, "support");
    const matchingSubscriberIds = await Promise.all(
      ["Needle one", "Needle two", "Needle three"].map((name) =>
        addSubscriber(t, name, "active", "pppoe"),
      ),
    );
    await t.run((ctx) =>
      ctx.db.patch(matchingSubscriberIds[0], {
        pppoeUsername: "private-user",
        pppoePassword: "private-password",
      }),
    );
    for (const name of ["No match one", "No match two", "No match three"]) {
      await addSubscriber(t, name, "active", "pppoe");
    }
    await addSubscriber(t, "Needle suspended", "suspended", "pppoe");
    await addSubscriber(t, "Needle hotspot", "active", "hotspot");

    const support = t.withIdentity({ tokenIdentifier: SUPPORT_ID });
    const filteredPage = await support.query(api.subscribers.list, {
      paginationOpts: { numItems: 2, cursor: null },
      status: "active",
      connectionType: "pppoe",
    });
    expect(filteredPage.page).toHaveLength(2);
    expect(
      filteredPage.page.every((subscriber) => subscriber.status === "active"),
    ).toBe(true);
    expect(
      filteredPage.page.every(
        (subscriber) => subscriber.connectionType === "pppoe",
      ),
    ).toBe(true);

    const firstSearchPage = await support.query(api.subscribers.list, {
      paginationOpts: { numItems: 2, cursor: null },
      status: "active",
      connectionType: "pppoe",
      search: "needle",
    });
    const secondSearchPage = await support.query(api.subscribers.list, {
      paginationOpts: { numItems: 2, cursor: firstSearchPage.continueCursor },
      status: "active",
      connectionType: "pppoe",
      search: "needle",
    });
    expect(
      firstSearchPage.page.map((subscriber) => subscriber.name),
    ).toHaveLength(2);
    expect(
      secondSearchPage.page.map((subscriber) => subscriber.name),
    ).toHaveLength(1);
    expect(
      [...firstSearchPage.page, ...secondSearchPage.page].map(
        (subscriber) => subscriber.name,
      ),
    ).toEqual(
      expect.arrayContaining(["Needle one", "Needle two", "Needle three"]),
    );
    expect(
      new Set(
        [...firstSearchPage.page, ...secondSearchPage.page].map((s) => s._id),
      ).size,
    ).toBe(3);
    for (const subscriber of [
      ...firstSearchPage.page,
      ...secondSearchPage.page,
    ]) {
      expect(subscriber).not.toHaveProperty("pppoeUsername");
      expect(subscriber).not.toHaveProperty("pppoePassword");
    }
  });

  it("applies transaction filters before pagination and paginates substring search matches", async () => {
    const t = convexTest(schema, modules);
    await addUser(t, FINANCE_ID, "finance");
    const subscriberId = await addSubscriber(
      t,
      "Named subscriber",
      "active",
      "pppoe",
    );
    await t.run(async (ctx) => {
      for (const reference of ["NEEDLE-1", "NEEDLE-2", "NEEDLE-3"]) {
        await ctx.db.insert("transactions", {
          subscriberId,
          amount: 100,
          type: "payment",
          method: "mpesa",
          reference,
          status: "completed",
          createdAt: new Date().toISOString(),
        });
      }
      for (const reference of ["OTHER-1", "OTHER-2", "OTHER-3"]) {
        await ctx.db.insert("transactions", {
          subscriberId,
          amount: 100,
          type: "refund",
          method: "cash",
          reference,
          status: "failed",
          createdAt: new Date().toISOString(),
        });
      }
      for (const reference of ["FILTERED-1", "FILTERED-2"]) {
        await ctx.db.insert("transactions", {
          subscriberId,
          amount: 100,
          type: "refund",
          method: "cash",
          reference,
          status: "completed",
          createdAt: new Date().toISOString(),
        });
      }
    });

    const finance = t.withIdentity({ tokenIdentifier: FINANCE_ID });
    const filteredPage = await finance.query(api.transactions.list, {
      paginationOpts: { numItems: 2, cursor: null },
      status: "completed",
      method: "mpesa",
      type: "payment",
    });
    expect(filteredPage.page).toHaveLength(2);
    expect(
      filteredPage.page.every((transaction) =>
        transaction.reference?.startsWith("NEEDLE"),
      ),
    ).toBe(true);

    const firstSearchPage = await finance.query(api.transactions.list, {
      paginationOpts: { numItems: 2, cursor: null },
      status: "completed",
      method: "mpesa",
      type: "payment",
      search: "needle",
    });
    const secondSearchPage = await finance.query(api.transactions.list, {
      paginationOpts: { numItems: 2, cursor: firstSearchPage.continueCursor },
      status: "completed",
      method: "mpesa",
      type: "payment",
      search: "needle",
    });
    expect(firstSearchPage.page).toHaveLength(2);
    expect(secondSearchPage.page).toHaveLength(1);
    expect(
      [...firstSearchPage.page, ...secondSearchPage.page].map(
        (transaction) => transaction.reference,
      ),
    ).toEqual(expect.arrayContaining(["NEEDLE-1", "NEEDLE-2", "NEEDLE-3"]));
  });
});
