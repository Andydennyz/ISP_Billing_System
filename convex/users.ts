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
    return users.map(({ _id, name, email, role }) => ({ _id, name, email, role }));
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
