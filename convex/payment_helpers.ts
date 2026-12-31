import { ConvexError, v } from "convex/values";
import { internalMutation, internalQuery } from "./_generated/server";
import { hasActiveMpesaPayment, normalizeKenyanPhone } from "./payment_utils";

export const createPaymentAttempt = internalMutation({
  args: {
    tokenIdentifier: v.string(),
    invoiceId: v.id("invoices"),
    shortcode: v.string(),
    environment: v.union(v.literal("sandbox"), v.literal("production")),
  },
  handler: async (ctx, args) => {
    const user = await ctx.db
      .query("users")
      .withIndex("by_token", (q) =>
        q.eq("tokenIdentifier", args.tokenIdentifier),
      )
      .unique();
    if (!user?.subscriberId) {
      throw new ConvexError({
        code: "FORBIDDEN",
        message: "Your sign-in account is not linked to a subscriber",
      });
    }

    const [invoice, subscriber] = await Promise.all([
      ctx.db.get("invoices", args.invoiceId),
      ctx.db.get("subscribers", user.subscriberId),
    ]);
    if (!invoice || invoice.subscriberId !== user.subscriberId || !subscriber) {
      throw new ConvexError({
        code: "NOT_FOUND",
        message: "Invoice not found for this account",
      });
    }
    if (invoice.status !== "pending" && invoice.status !== "overdue") {
      throw new ConvexError({
        code: "CONFLICT",
        message: "Only pending or overdue invoices can be paid online",
      });
    }
    if (!Number.isSafeInteger(invoice.amount) || invoice.amount <= 0) {
      throw new ConvexError({
        code: "BAD_REQUEST",
        message:
          "This invoice amount is not a valid whole-KSh M-Pesa amount; contact billing support",
      });
    }

    if (await hasActiveMpesaPayment(ctx, invoice._id)) {
      throw new ConvexError({
        code: "CONFLICT",
        message:
          "An M-Pesa payment is already being processed for this invoice",
      });
    }

    const phone = normalizeKenyanPhone(subscriber.phone);
    const now = new Date().toISOString();
    const paymentRequestId = await ctx.db.insert("mpesa_payment_requests", {
      subscriberId: subscriber._id,
      invoiceId: invoice._id,
      initiatedByUserId: user._id,
      invoiceNumber: invoice.invoiceNumber,
      amount: invoice.amount,
      phone,
      shortcode: args.shortcode,
      environment: args.environment,
      status: "initiated",
      createdAt: now,
      updatedAt: now,
    });
    return {
      paymentRequestId,
      invoiceNumber: invoice.invoiceNumber,
      amount: invoice.amount,
      phone,
    };
  },
});

export const saveCheckoutRequest = internalMutation({
  args: {
    paymentRequestId: v.id("mpesa_payment_requests"),
    merchantRequestId: v.string(),
    checkoutRequestId: v.string(),
  },
  handler: async (ctx, args) => {
    const request = await ctx.db.get(
      "mpesa_payment_requests",
      args.paymentRequestId,
    );
    if (!request)
      throw new ConvexError({
        code: "NOT_FOUND",
        message: "Payment request not found",
      });
    if (request.status !== "initiated") return;

    const duplicate = await ctx.db
      .query("mpesa_payment_requests")
      .withIndex("by_checkout_request", (q) =>
        q.eq("checkoutRequestId", args.checkoutRequestId),
      )
      .unique();
    if (duplicate && duplicate._id !== request._id) {
      throw new ConvexError({
        code: "CONFLICT",
        message: "M-Pesa returned a duplicate checkout ID",
      });
    }
    await ctx.db.patch("mpesa_payment_requests", request._id, {
      merchantRequestId: args.merchantRequestId,
      checkoutRequestId: args.checkoutRequestId,
      status: "pending",
      updatedAt: new Date().toISOString(),
    });
  },
});

export const failInitiation = internalMutation({
  args: {
    paymentRequestId: v.id("mpesa_payment_requests"),
    resultCode: v.optional(v.string()),
    resultDesc: v.string(),
  },
  handler: async (ctx, args) => {
    const request = await ctx.db.get(
      "mpesa_payment_requests",
      args.paymentRequestId,
    );
    if (!request || request.status !== "initiated") return;
    await ctx.db.patch("mpesa_payment_requests", request._id, {
      status: "failed",
      resultCode: args.resultCode,
      resultDesc: args.resultDesc.slice(0, 500),
      updatedAt: new Date().toISOString(),
    });
  },
});

export const getRequestByCheckoutId = internalQuery({
  args: { checkoutRequestId: v.string() },
  handler: async (ctx, args) =>
    await ctx.db
      .query("mpesa_payment_requests")
      .withIndex("by_checkout_request", (q) =>
        q.eq("checkoutRequestId", args.checkoutRequestId),
      )
      .unique(),
});

export const getOwnedRequest = internalQuery({
  args: {
    tokenIdentifier: v.string(),
    paymentRequestId: v.id("mpesa_payment_requests"),
  },
  handler: async (ctx, args) => {
    const user = await ctx.db
      .query("users")
      .withIndex("by_token", (q) =>
        q.eq("tokenIdentifier", args.tokenIdentifier),
      )
      .unique();
    const request = await ctx.db.get(
      "mpesa_payment_requests",
      args.paymentRequestId,
    );
    if (
      !user?.subscriberId ||
      !request ||
      request.subscriberId !== user.subscriberId
    ) {
      throw new ConvexError({
        code: "NOT_FOUND",
        message: "Payment request not found",
      });
    }
    return request;
  },
});

export const completeVerifiedPayment = internalMutation({
  args: {
    checkoutRequestId: v.string(),
    resultCode: v.string(),
    resultDesc: v.string(),
    receiptNumber: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const request = await ctx.db
      .query("mpesa_payment_requests")
      .withIndex("by_checkout_request", (q) =>
        q.eq("checkoutRequestId", args.checkoutRequestId),
      )
      .unique();
    if (!request)
      throw new ConvexError({
        code: "NOT_FOUND",
        message: "Payment request not found",
      });
    if (request.status === "completed") return;

    const [invoice, subscriber] = await Promise.all([
      ctx.db.get("invoices", request.invoiceId),
      ctx.db.get("subscribers", request.subscriberId),
    ]);
    const now = new Date().toISOString();
    const transactionId = await ctx.db.insert("transactions", {
      subscriberId: subscriber?._id,
      invoiceId: invoice?._id,
      amount: request.amount,
      type: "payment",
      method: "mpesa",
      reference: args.receiptNumber ?? request.checkoutRequestId,
      status: "completed",
      notes: "M-Pesa Daraja STK Push",
      createdAt: now,
    });

    if (
      invoice &&
      (invoice.status === "pending" || invoice.status === "overdue")
    ) {
      await ctx.db.patch("invoices", invoice._id, {
        status: "paid",
        paidDate: now,
      });
    }
    if (subscriber) {
      await ctx.db.patch("subscribers", subscriber._id, {
        balance: subscriber.balance + request.amount,
      });
    }
    await ctx.db.patch("mpesa_payment_requests", request._id, {
      status: "completed",
      resultCode: args.resultCode,
      resultDesc: args.resultDesc.slice(0, 500),
      receiptNumber: args.receiptNumber,
      completedAt: now,
      updatedAt: now,
    });
    await ctx.db.insert("audit_logs", {
      userId: "mpesa:verified-callback",
      action: "complete_mpesa_payment",
      resource: "transaction",
      resourceId: transactionId,
      details: `Verified M-Pesa payment for ${request.invoiceNumber}`,
      createdAt: now,
    });
  },
});

export const failVerifiedPayment = internalMutation({
  args: {
    checkoutRequestId: v.string(),
    resultCode: v.string(),
    resultDesc: v.string(),
  },
  handler: async (ctx, args) => {
    const request = await ctx.db
      .query("mpesa_payment_requests")
      .withIndex("by_checkout_request", (q) =>
        q.eq("checkoutRequestId", args.checkoutRequestId),
      )
      .unique();
    if (!request || request.status === "completed") return;
    await ctx.db.patch("mpesa_payment_requests", request._id, {
      status: "failed",
      resultCode: args.resultCode,
      resultDesc: args.resultDesc.slice(0, 500),
      updatedAt: new Date().toISOString(),
    });
  },
});
