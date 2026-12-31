import { ConvexError, v } from "convex/values";
import { mutation, query } from "./_generated/server";
import { requireAdmin } from "./authorization";

const roleValidator = v.union(
  v.literal("admin"),
  v.literal("staff"),
  v.literal("operator"),
  v.literal("finance"),
  v.literal("support"),
);

export const updateCurrentUser = mutation({
  args: {},
  handler: async (ctx) => {
    const identity = await ctx.auth.getUserIdentity();
    if (!identity) {
      throw new ConvexError({
        code: "UNAUTHENTICATED",
        message: "User not logged in",
      });
    }

    // Check if we've already stored this identity before.
    const user = await ctx.db
      .query("users")
      .withIndex("by_token", (q) =>
        q.eq("tokenIdentifier", identity.tokenIdentifier),
      )
      .unique();
    let userId = user?._id;
    if (userId === undefined) {
      userId = await ctx.db.insert("users", {
        name: identity.name,
        email: identity.email,
        tokenIdentifier: identity.tokenIdentifier,
      });
    }

    const configuredTokenIdentifier = process.env.INITIAL_ADMIN_TOKEN_IDENTIFIER;
    if (configuredTokenIdentifier === identity.tokenIdentifier) {
      const admins = await ctx.db
        .query("users")
        .filter((q) => q.eq(q.field("role"), "admin"))
        .take(1);
      if (admins.length === 0) {
        await ctx.db.patch(userId, { role: "admin" });
        await ctx.db.insert("audit_logs", {
          userId: identity.tokenIdentifier,
          action: "bootstrap_admin",
          resource: "user",
          resourceId: userId,
          details: "Bootstrapped the initial administrator",
          createdAt: new Date().toISOString(),
        });
      }
    }

    return userId;
  },
});

export const setRole = mutation({
  args: { userId: v.id("users"), role: roleValidator },
  handler: async (ctx, args) => {
    const { identity } = await requireAdmin(ctx);
    const target = await ctx.db.get(args.userId);
    if (!target) throw new ConvexError({ code: "NOT_FOUND", message: "User not found" });

    if (target.role === "admin" && args.role !== "admin") {
      const admins = await ctx.db
        .query("users")
        .filter((q) => q.eq(q.field("role"), "admin"))
        .take(2);
      if (admins.length <= 1) {
        throw new ConvexError({ code: "CONFLICT", message: "The last administrator cannot be demoted" });
      }
    }

    await ctx.db.patch(target._id, { role: args.role });
    await ctx.db.insert("audit_logs", {
      userId: identity.tokenIdentifier,
      action: "set_role",
      resource: "user",
      resourceId: target._id,
      details: `Changed role from ${target.role ?? "unassigned"} to ${args.role}`,
      createdAt: new Date().toISOString(),
    });
  },
});

export const listUsers = query({
  args: {},
  handler: async (ctx) => {
    await requireAdmin(ctx);
    const users = await ctx.db.query("users").collect();
    return await Promise.all(
      users.map(async ({ _id, name, email, role, subscriberId }) => {
        const subscriber = subscriberId ? await ctx.db.get("subscribers", subscriberId) : null;
        return {
          _id,
          name,
          email,
          role,
          subscriberId,
          linkedSubscriber: subscriber
            ? { _id: subscriber._id, name: subscriber.name, phone: subscriber.phone }
            : null,
        };
      }),
    );
  },
});

export const searchSubscribersForPortalLink = query({
  args: {
    userId: v.id("users"),
    search: v.string(),
  },
  handler: async (ctx, args) => {
    await requireAdmin(ctx);
    const search = args.search.trim();
    if (search.length < 2) return [];

    const [byName, byPhone] = await Promise.all([
      ctx.db
        .query("subscribers")
        .withSearchIndex("search_name", (q) => q.search("name", search))
        .take(30),
      ctx.db
        .query("subscribers")
        .withIndex("by_phone", (q) => q.eq("phone", search))
        .take(30),
    ]);
    const candidates = new Map(
      [...byName, ...byPhone].map((subscriber) => [subscriber._id, subscriber]),
    );

    const linkable = await Promise.all(
      [...candidates.values()].map(async (subscriber) => {
        const existingLink = await ctx.db
          .query("users")
          .withIndex("by_subscriber", (q) => q.eq("subscriberId", subscriber._id))
          .unique();
        if (existingLink && existingLink._id !== args.userId) return null;
        return {
          _id: subscriber._id,
          name: subscriber.name,
          phone: subscriber.phone,
          email: subscriber.email,
        };
      }),
    );
    return linkable.filter((subscriber) => subscriber !== null);
  },
});

export const setSubscriberPortalLink = mutation({
  args: {
    userId: v.id("users"),
    subscriberId: v.optional(v.id("subscribers")),
  },
  handler: async (ctx, args) => {
    const { identity } = await requireAdmin(ctx);
    const user = await ctx.db.get("users", args.userId);
    if (!user) throw new ConvexError({ code: "NOT_FOUND", message: "User not found" });

    if (args.subscriberId) {
      const subscriber = await ctx.db.get("subscribers", args.subscriberId);
      if (!subscriber) {
        throw new ConvexError({ code: "NOT_FOUND", message: "Subscriber not found" });
      }
      const linkedUser = await ctx.db
        .query("users")
        .withIndex("by_subscriber", (q) => q.eq("subscriberId", args.subscriberId))
        .unique();
      if (linkedUser && linkedUser._id !== user._id) {
        throw new ConvexError({
          code: "CONFLICT",
          message: "That subscriber is already linked to another sign-in account",
        });
      }
    }

    await ctx.db.patch("users", user._id, { subscriberId: args.subscriberId });
    await ctx.db.insert("audit_logs", {
      userId: identity.tokenIdentifier,
      action: args.subscriberId ? "link_subscriber_portal" : "unlink_subscriber_portal",
      resource: "user",
      resourceId: user._id,
      details: args.subscriberId
        ? `Linked subscriber ${args.subscriberId} to portal account`
        : "Unlinked subscriber portal account",
      createdAt: new Date().toISOString(),
    });
  },
});

export const getCurrentUser = query({
  args: {},
  handler: async (ctx) => {
    const identity = await ctx.auth.getUserIdentity();
    if (!identity) {
      throw new ConvexError({
        code: "UNAUTHENTICATED",
        message: "Called getCurrentUser without authentication present",
      });
    }
    const user = await ctx.db
      .query("users")
      .withIndex("by_token", (q) =>
        q.eq("tokenIdentifier", identity.tokenIdentifier),
      )
      .unique();
    return user;
  },
});
