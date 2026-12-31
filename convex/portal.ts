import { ConvexError, v } from "convex/values";
import { mutation, query } from "./_generated/server";
import type { MutationCtx, QueryCtx } from "./_generated/server";
import { env } from "./_generated/server";

type PortalCtx = QueryCtx | MutationCtx;

async function getPortalAccount(ctx: PortalCtx) {
  const identity = await ctx.auth.getUserIdentity();
  if (!identity) {
    throw new ConvexError({
      code: "UNAUTHENTICATED",
      message: "Sign in to access the client portal",
    });
  }

  const user = await ctx.db
    .query("users")
    .withIndex("by_token", (q) =>
      q.eq("tokenIdentifier", identity.tokenIdentifier),
    )
    .unique();
  if (!user?.subscriberId) return null;

  const subscriber = await ctx.db.get("subscribers", user.subscriberId);
  if (!subscriber) return null;
  return { identity, user, subscriber };
}

function requirePortalAccount(
  account: Awaited<ReturnType<typeof getPortalAccount>>,
) {
  if (!account) {
    throw new ConvexError({
      code: "FORBIDDEN",
      message:
        "Your sign-in account is not linked to a subscriber. Contact support to link it.",
    });
  }
  return account;
}

export const getDashboard = query({
  args: {},
  handler: async (ctx) => {
    const account = await getPortalAccount(ctx);
    if (!account) return null;
    const { subscriber } = account;
    const [
      pkg,
      invoices,
      transactions,
      tickets,
      sessions,
      recentPaymentRequests,
      pendingPaymentRequests,
      initiatedPaymentRequests,
    ] = await Promise.all([
      subscriber.packageId
        ? ctx.db.get("packages", subscriber.packageId)
        : null,
      ctx.db
        .query("invoices")
        .withIndex("by_subscriber", (q) => q.eq("subscriberId", subscriber._id))
        .order("desc")
        .take(25),
      ctx.db
        .query("transactions")
        .withIndex("by_subscriber", (q) => q.eq("subscriberId", subscriber._id))
        .order("desc")
        .take(25),
      ctx.db
        .query("tickets")
        .withIndex("by_subscriber", (q) => q.eq("subscriberId", subscriber._id))
        .order("desc")
        .take(25),
      ctx.db
        .query("router_sessions")
        .withIndex("by_subscriber", (q) => q.eq("subscriberId", subscriber._id))
        .order("desc")
        .take(25),
      ctx.db
        .query("mpesa_payment_requests")
        .withIndex("by_subscriber", (q) => q.eq("subscriberId", subscriber._id))
        .order("desc")
        .take(25),
      ctx.db
        .query("mpesa_payment_requests")
        .withIndex("by_subscriber_and_status", (q) =>
          q.eq("subscriberId", subscriber._id).eq("status", "pending"),
        )
        .order("desc")
        .take(100),
      ctx.db
        .query("mpesa_payment_requests")
        .withIndex("by_subscriber_and_status", (q) =>
          q.eq("subscriberId", subscriber._id).eq("status", "initiated"),
        )
        .order("desc")
        .take(100),
    ]);
    const paymentRequests = [
      ...new Map(
        [
          ...recentPaymentRequests,
          ...pendingPaymentRequests,
          ...initiatedPaymentRequests,
        ].map((request) => [request._id, request]),
      ).values(),
    ].sort((a, b) => b.createdAt.localeCompare(a.createdAt));

    return {
      subscriber: {
        _id: subscriber._id,
        name: subscriber.name,
        email: subscriber.email,
        phone: subscriber.phone,
        address: subscriber.address,
        status: subscriber.status,
        connectionType: subscriber.connectionType,
        monthlyFee: subscriber.monthlyFee,
        balance: subscriber.balance,
        isOnline: subscriber.isOnline,
        lastSeen: subscriber.lastSeen,
      },
      package: pkg
        ? {
            name: pkg.name,
            speed: pkg.speed,
            downloadSpeed: pkg.downloadSpeed,
            uploadSpeed: pkg.uploadSpeed,
            description: pkg.description,
          }
        : null,
      invoices,
      transactions: transactions.map(
        ({ _id, amount, type, method, reference, status, createdAt }) => ({
          _id,
          amount,
          type,
          method,
          reference,
          status,
          createdAt,
        }),
      ),
      tickets: tickets.map(
        ({
          _id,
          title,
          description,
          status,
          priority,
          category,
          createdAt,
          resolvedAt,
        }) => ({
          _id,
          title,
          description,
          status,
          priority,
          category,
          createdAt,
          resolvedAt,
        }),
      ),
      sessions: sessions.map(
        ({
          _id,
          startTime,
          stopTime,
          sessionTime,
          inputOctets,
          outputOctets,
          inputGigawords,
          outputGigawords,
          status,
        }) => ({
          _id,
          startTime,
          stopTime,
          sessionTime,
          inputOctets,
          outputOctets,
          inputGigawords,
          outputGigawords,
          status,
        }),
      ),
      paymentRequests: paymentRequests.map(
        ({
          _id,
          invoiceId,
          invoiceNumber,
          amount,
          status,
          resultDesc,
          receiptNumber,
          createdAt,
          checkoutRequestId,
        }) => ({
          _id,
          invoiceId,
          invoiceNumber,
          amount,
          status,
          resultDesc,
          receiptNumber,
          createdAt,
          canRefresh: Boolean(checkoutRequestId) && status === "pending",
        }),
      ),
      paymentsEnabled: Boolean(
        env.MPESA_CONSUMER_KEY &&
        env.MPESA_CONSUMER_SECRET &&
        env.MPESA_SHORTCODE &&
        env.MPESA_PASSKEY,
      ),
    };
  },
});

export const updateContactDetails = mutation({
  args: {
    phone: v.string(),
    email: v.optional(v.string()),
    address: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const { identity, subscriber } = requirePortalAccount(
      await getPortalAccount(ctx),
    );
    const phone = args.phone.trim();
    const email = args.email?.trim() || undefined;
    const address = args.address?.trim() || undefined;

    if (!phone || phone.length > 32) {
      throw new ConvexError({
        code: "BAD_REQUEST",
        message: "Phone number must be 1-32 characters",
      });
    }
    if (
      email &&
      (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))
    ) {
      throw new ConvexError({
        code: "BAD_REQUEST",
        message: "Enter a valid email address",
      });
    }
    if (address && address.length > 250) {
      throw new ConvexError({
        code: "BAD_REQUEST",
        message: "Address must be 250 characters or fewer",
      });
    }

    await ctx.db.patch("subscribers", subscriber._id, {
      phone,
      email,
      address,
    });
    await ctx.db.insert("audit_logs", {
      userId: identity.tokenIdentifier,
      action: "portal_update_contact",
      resource: "subscriber",
      resourceId: subscriber._id,
      details: "Updated subscriber contact details from the client portal",
      createdAt: new Date().toISOString(),
    });
  },
});

export const createTicket = mutation({
  args: {
    title: v.string(),
    description: v.string(),
    category: v.union(
      v.literal("connectivity"),
      v.literal("billing"),
      v.literal("hardware"),
      v.literal("other"),
    ),
  },
  handler: async (ctx, args) => {
    const { identity, subscriber } = requirePortalAccount(
      await getPortalAccount(ctx),
    );
    const title = args.title.trim();
    const description = args.description.trim();
    if (!title || title.length > 120) {
      throw new ConvexError({
        code: "BAD_REQUEST",
        message: "Ticket title must be 1-120 characters",
      });
    }
    if (!description || description.length > 2000) {
      throw new ConvexError({
        code: "BAD_REQUEST",
        message: "Description must be 1-2000 characters",
      });
    }

    const ticketId = await ctx.db.insert("tickets", {
      subscriberId: subscriber._id,
      title,
      description,
      status: "open",
      priority: "medium",
      category: args.category,
      createdAt: new Date().toISOString(),
    });
    await ctx.db.insert("audit_logs", {
      userId: identity.tokenIdentifier,
      action: "portal_create_ticket",
      resource: "ticket",
      resourceId: ticketId,
      details: `Subscriber opened ticket: ${title}`,
      createdAt: new Date().toISOString(),
    });
    return ticketId;
  },
});
