import { convexTest } from "convex-test";
import { describe, expect, it, vi } from "vitest";
import { internal } from "./_generated/api";
import schema from "./schema";
import { modules } from "./test.setup";

const CUSTOMER = "test|mpesa-customer";

describe("M-Pesa payment records", () => {
  it("rejects invoices outside the signed-in subscriber account", async () => {
    const t = convexTest(schema, modules);
    const linkedSubscriberId = await t.run((ctx) =>
      ctx.db.insert("subscribers", {
        name: "Linked subscriber",
        phone: "+254700000009",
        status: "active",
        connectionType: "pppoe",
        monthlyFee: 1000,
        balance: 0,
        isOnline: false,
        createdAt: new Date().toISOString(),
      }),
    );
    const anotherSubscriberId = await t.run((ctx) =>
      ctx.db.insert("subscribers", {
        name: "Another subscriber",
        phone: "+254700000010",
        status: "active",
        connectionType: "pppoe",
        monthlyFee: 1000,
        balance: 0,
        isOnline: false,
        createdAt: new Date().toISOString(),
      }),
    );
    await t.run((ctx) =>
      ctx.db.insert("users", {
        tokenIdentifier: CUSTOMER,
        name: "Customer",
        subscriberId: linkedSubscriberId,
      }),
    );
    const invoiceId = await t.run((ctx) =>
      ctx.db.insert("invoices", {
        subscriberId: anotherSubscriberId,
        amount: 1000,
        status: "pending",
        dueDate: "2027-01-10",
        description: "Service",
        invoiceNumber: "INV-PRIVATE",
        createdAt: new Date().toISOString(),
      }),
    );

    await expect(
      t.mutation(internal.payment_helpers.createPaymentAttempt, {
        tokenIdentifier: CUSTOMER,
        invoiceId,
        shortcode: "123456",
        environment: "sandbox",
      }),
    ).rejects.toThrow(/Invoice not found for this account/);
    expect(
      await t.run((ctx) => ctx.db.query("mpesa_payment_requests").collect()),
    ).toHaveLength(0);
  });

  it("records a verified payment once and prevents later failure callbacks downgrading it", async () => {
    const t = convexTest(schema, modules);
    const subscriberId = await t.run((ctx) =>
      ctx.db.insert("subscribers", {
        name: "M-Pesa subscriber",
        phone: "+254700000011",
        status: "active",
        connectionType: "pppoe",
        monthlyFee: 1500,
        balance: 0,
        isOnline: false,
        createdAt: new Date().toISOString(),
      }),
    );
    await t.run((ctx) =>
      ctx.db.insert("users", {
        tokenIdentifier: CUSTOMER,
        subscriberId,
        name: "Customer",
      }),
    );
    const invoiceId = await t.run((ctx) =>
      ctx.db.insert("invoices", {
        subscriberId,
        amount: 1500,
        status: "pending",
        dueDate: "2027-01-10",
        description: "Monthly internet",
        invoiceNumber: "INV-MPESA",
        createdAt: new Date().toISOString(),
      }),
    );
    const attempt = await t.mutation(
      internal.payment_helpers.createPaymentAttempt,
      {
        tokenIdentifier: CUSTOMER,
        invoiceId,
        shortcode: "123456",
        environment: "sandbox",
      },
    );
    await t.mutation(internal.payment_helpers.saveCheckoutRequest, {
      paymentRequestId: attempt.paymentRequestId,
      merchantRequestId: "merchant-1",
      checkoutRequestId: "checkout-1",
    });

    const verifiedPayment = {
      checkoutRequestId: "checkout-1",
      resultCode: "0",
      resultDesc: "The service request is successful",
      receiptNumber: "QWE123ABC",
    };
    await t.mutation(
      internal.payment_helpers.completeVerifiedPayment,
      verifiedPayment,
    );
    await t.mutation(
      internal.payment_helpers.completeVerifiedPayment,
      verifiedPayment,
    );
    await t.mutation(internal.payment_helpers.failVerifiedPayment, {
      checkoutRequestId: "checkout-1",
      resultCode: "1032",
      resultDesc: "Cancelled",
    });

    const result = await t.run(async (ctx) => ({
      subscriber: await ctx.db.get(subscriberId),
      invoice: await ctx.db.get(invoiceId),
      transactions: await ctx.db.query("transactions").collect(),
      request: await ctx.db
        .query("mpesa_payment_requests")
        .withIndex("by_checkout_request", (q) =>
          q.eq("checkoutRequestId", "checkout-1"),
        )
        .unique(),
    }));
    expect(result.subscriber?.balance).toBe(1500);
    expect(result.invoice?.status).toBe("paid");
    expect(result.transactions).toHaveLength(1);
    expect(result.transactions[0]).toMatchObject({
      amount: 1500,
      method: "mpesa",
      status: "completed",
      reference: "QWE123ABC",
    });
    expect(result.request?.status).toBe("completed");
  });

  it("verifies callback claims with Daraja before recording a payment", async () => {
    const t = convexTest(schema, modules);
    const subscriberId = await t.run((ctx) =>
      ctx.db.insert("subscribers", {
        name: "Callback subscriber",
        phone: "+254700000012",
        status: "active",
        connectionType: "pppoe",
        monthlyFee: 1500,
        balance: 0,
        isOnline: false,
        createdAt: new Date().toISOString(),
      }),
    );
    await t.run((ctx) =>
      ctx.db.insert("users", {
        tokenIdentifier: CUSTOMER,
        subscriberId,
        name: "Customer",
      }),
    );
    const invoiceId = await t.run((ctx) =>
      ctx.db.insert("invoices", {
        subscriberId,
        amount: 1500,
        status: "pending",
        dueDate: "2027-01-10",
        description: "Monthly internet",
        invoiceNumber: "INV-CALLBACK",
        createdAt: new Date().toISOString(),
      }),
    );
    const attempt = await t.mutation(
      internal.payment_helpers.createPaymentAttempt,
      {
        tokenIdentifier: CUSTOMER,
        invoiceId,
        shortcode: "123456",
        environment: "sandbox",
      },
    );
    await t.mutation(internal.payment_helpers.saveCheckoutRequest, {
      paymentRequestId: attempt.paymentRequestId,
      merchantRequestId: "merchant-callback",
      checkoutRequestId: "checkout-callback",
    });

    vi.stubEnv("MPESA_CONSUMER_KEY", "test-key");
    vi.stubEnv("MPESA_CONSUMER_SECRET", "test-secret");
    vi.stubEnv("MPESA_SHORTCODE", "123456");
    vi.stubEnv("MPESA_PASSKEY", "test-passkey");
    vi.stubEnv("MPESA_ENV", "sandbox");
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ access_token: "access-token" }), {
          status: 200,
        }),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            ResponseCode: "0",
            ResultCode: "1032",
            ResultDesc: "Request cancelled by user",
          }),
          { status: 200 },
        ),
      );
    vi.stubGlobal("fetch", fetchMock);

    try {
      await t.action(internal.payments.processDarajaCallback, {
        checkoutRequestId: "checkout-callback",
        metadata: [
          { name: "Amount", value: 1500 },
          { name: "PhoneNumber", value: 254700000012 },
          { name: "MpesaReceiptNumber", value: "FORGED-RECEIPT" },
        ],
      });
    } finally {
      vi.unstubAllEnvs();
      vi.unstubAllGlobals();
    }

    const result = await t.run(async (ctx) => ({
      invoice: await ctx.db.get(invoiceId),
      transactions: await ctx.db.query("transactions").collect(),
      request: await ctx.db
        .query("mpesa_payment_requests")
        .withIndex("by_checkout_request", (q) =>
          q.eq("checkoutRequestId", "checkout-callback"),
        )
        .unique(),
    }));
    expect(result.invoice?.status).toBe("pending");
    expect(result.transactions).toHaveLength(0);
    expect(result.request?.status).toBe("failed");
    expect(result.request?.receiptNumber).toBeUndefined();
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
});
