import { query, mutation } from "./_generated/server";
import { ConvexError, v } from "convex/values";
import { paginationOptsValidator } from "convex/server";
import type { Id } from "./_generated/dataModel.d.ts";
import { requireAdmin, requireRole } from "./authorization";
import { encryptPppoePassword, isEncryptedPppoePassword } from "./credential_crypto";

function withoutPppoeCredentials<T extends { pppoeUsername?: string; pppoePassword?: string }>(
  subscriber: T,
) {
  const { pppoeUsername: _username, pppoePassword: _password, ...safeSubscriber } = subscriber;
  return safeSubscriber;
}

// ─── List with search + filter ───────────────────────────────────────────────
export const list = query({
  args: {
    paginationOpts: paginationOptsValidator,
    status: v.optional(
      v.union(
        v.literal("active"),
        v.literal("suspended"),
        v.literal("expired"),
        v.literal("pending"),
        v.literal("all"),
      ),
    ),
    connectionType: v.optional(
      v.union(v.literal("pppoe"), v.literal("hotspot"), v.literal("static"), v.literal("all")),
    ),
    search: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    await requireRole(ctx, ["support", "finance"]);
    const status = args.status && args.status !== "all" ? args.status : undefined;
    const connectionType =
      args.connectionType && args.connectionType !== "all" ? args.connectionType : undefined;
    const createOrderedQuery = () => {
      const queryBuilder =
        status && connectionType
          ? ctx.db
              .query("subscribers")
              .withIndex("by_status_and_connection_type", (q) =>
                q.eq("status", status).eq("connectionType", connectionType),
              )
          : status
            ? ctx.db
                .query("subscribers")
                .withIndex("by_status", (q) => q.eq("status", status))
            : connectionType
              ? ctx.db
                  .query("subscribers")
                  .withIndex("by_connection_type", (q) =>
                    q.eq("connectionType", connectionType),
                  )
              : ctx.db.query("subscribers");
      return queryBuilder.order("desc");
    };
    const search = args.search?.toLowerCase();

    if (search) {
      const matchingSubscribers = (await createOrderedQuery().collect()).filter(
        (subscriber) =>
          subscriber.name.toLowerCase().includes(search) ||
          subscriber.phone.toLowerCase().includes(search) ||
          (subscriber.email?.toLowerCase().includes(search) ?? false) ||
          (subscriber.ipAddress?.toLowerCase().includes(search) ?? false),
      );
      const cursor = args.paginationOpts.cursor;
      const start = cursor === null ? 0 : Number(cursor);
      if (!Number.isSafeInteger(start) || start < 0) {
        throw new ConvexError({ code: "BAD_REQUEST", message: "Invalid search pagination cursor" });
      }
      const end = Math.min(start + args.paginationOpts.numItems, matchingSubscribers.length);
      const enriched = await Promise.all(
        matchingSubscribers.slice(start, end).map(async (subscriber) => {
          const pkg = subscriber.packageId ? await ctx.db.get(subscriber.packageId) : null;
          return {
            ...withoutPppoeCredentials(subscriber),
            packageName: pkg?.name ?? null,
            packageSpeed: pkg?.speed ?? null,
          };
        }),
      );
      const isDone = end >= matchingSubscribers.length;
      return {
        page: enriched,
        isDone,
        continueCursor: isDone ? "" : String(end),
      };
    }

    const page = await createOrderedQuery().paginate(args.paginationOpts);
    const enriched = await Promise.all(
      page.page.map(async (subscriber) => {
        const pkg = subscriber.packageId ? await ctx.db.get(subscriber.packageId) : null;
        return {
          ...withoutPppoeCredentials(subscriber),
          packageName: pkg?.name ?? null,
          packageSpeed: pkg?.speed ?? null,
        };
      }),
    );
    return { ...page, page: enriched };
  },
});

// ─── Get single subscriber ────────────────────────────────────────────────────
export const getById = query({
  args: { id: v.id("subscribers") },
  handler: async (ctx, args) => {
    await requireRole(ctx, ["support", "finance"]);
    const sub = await ctx.db.get(args.id);
    if (!sub) return null;
    const pkg = sub.packageId ? await ctx.db.get(sub.packageId) : null;

    // Recent invoices
    const invoices = await ctx.db
      .query("invoices")
      .withIndex("by_subscriber", (q) => q.eq("subscriberId", args.id))
      .order("desc")
      .take(5);

    // Recent transactions
    const transactions = await ctx.db
      .query("transactions")
      .withIndex("by_subscriber", (q) => q.eq("subscriberId", args.id))
      .order("desc")
      .take(5);

    return {
      ...withoutPppoeCredentials(sub),
      package: pkg,
      invoices,
      transactions,
    };
  },
});

// ─── Get all packages (for form dropdowns) ────────────────────────────────────
export const getPackages = query({
  args: {},
  handler: async (ctx) => {
    await requireRole(ctx, ["support", "finance"]);
    return await ctx.db
      .query("packages")
      .withIndex("by_is_active", (q) => q.eq("isActive", true))
      .collect();
  },
});

// ─── Stats summary ────────────────────────────────────────────────────────────
export const getStats = query({
  args: {},
  handler: async (ctx) => {
    await requireRole(ctx, ["support", "finance"]);
    const all = await ctx.db.query("subscribers").collect();
    return {
      total: all.length,
      active: all.filter((s) => s.status === "active").length,
      suspended: all.filter((s) => s.status === "suspended").length,
      expired: all.filter((s) => s.status === "expired").length,
      pending: all.filter((s) => s.status === "pending").length,
      online: all.filter((s) => s.isOnline).length,
      pppoe: all.filter((s) => s.connectionType === "pppoe").length,
      hotspot: all.filter((s) => s.connectionType === "hotspot").length,
      staticConn: all.filter((s) => s.connectionType === "static").length,
    };
  },
});

// ─── Create subscriber ────────────────────────────────────────────────────────
export const create = mutation({
  args: {
    name: v.string(),
    email: v.optional(v.string()),
    phone: v.string(),
    status: v.union(
      v.literal("active"),
      v.literal("suspended"),
      v.literal("expired"),
      v.literal("pending"),
    ),
    connectionType: v.union(v.literal("pppoe"), v.literal("hotspot"), v.literal("static")),
    packageId: v.optional(v.id("packages")),
    ipAddress: v.optional(v.string()),
    macAddress: v.optional(v.string()),
    monthlyFee: v.number(),
    balance: v.number(),
    address: v.optional(v.string()),
    notes: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const { identity, user } = await requireRole(ctx, ["support"]);
    if (user.role !== "admin" && args.balance !== 0) {
      throw new ConvexError({
        code: "FORBIDDEN",
        message: "Opening subscriber balance must be zero; record payments through finance transactions",
      });
    }

    const id = await ctx.db.insert("subscribers", {
      ...args,
      isOnline: false,
      createdAt: new Date().toISOString(),
    });

    // Audit log
    await ctx.db.insert("audit_logs", {
      userId: identity.tokenIdentifier,
      action: "create",
      resource: "subscriber",
      resourceId: id,
      details: `Created subscriber: ${args.name}`,
      createdAt: new Date().toISOString(),
    });

    return id;
  },
});

export const setPppoeCredentials = mutation({
  args: {
    id: v.id("subscribers"),
    username: v.string(),
    password: v.string(),
  },
  handler: async (ctx, args) => {
    const { identity } = await requireRole(ctx, ["operator"]);
    const username = args.username.trim();
    if (!username || username.length > 128) {
      throw new ConvexError({ code: "BAD_REQUEST", message: "PPPoE username must be 1-128 characters" });
    }
    if (!args.password || args.password.length > 256) {
      throw new ConvexError({ code: "BAD_REQUEST", message: "PPPoE password must be 1-256 characters" });
    }

    const subscriber = await ctx.db.get(args.id);
    if (!subscriber) throw new ConvexError({ code: "NOT_FOUND", message: "Subscriber not found" });
    if (subscriber.connectionType === "static") {
      throw new ConvexError({
        code: "BAD_REQUEST",
        message: "Static subscribers do not use PPPoE credentials",
      });
    }

    const existing = await ctx.db
      .query("subscribers")
      .withIndex("by_pppoe_username", (q) => q.eq("pppoeUsername", username))
      .take(2);
    if (existing.some((record) => record._id !== subscriber._id)) {
      throw new ConvexError({ code: "CONFLICT", message: "PPPoE username is already in use" });
    }

    await ctx.db.patch(subscriber._id, {
      pppoeUsername: username,
      pppoePassword: await encryptPppoePassword(args.password),
    });
    await ctx.db.insert("audit_logs", {
      userId: identity.tokenIdentifier,
      action: "set_pppoe_credentials",
      resource: "subscriber",
      resourceId: subscriber._id,
      details: "Updated PPPoE credentials",
      createdAt: new Date().toISOString(),
    });
  },
});

export const encryptLegacyPppoeCredentials = mutation({
  args: { paginationOpts: paginationOptsValidator },
  handler: async (ctx, args) => {
    const { identity } = await requireAdmin(ctx);
    const page = await ctx.db.query("subscribers").order("asc").paginate(args.paginationOpts);
    let updated = 0;

    for (const subscriber of page.page) {
      const password = subscriber.pppoePassword;
      if (password && !isEncryptedPppoePassword(password)) {
        await ctx.db.patch(subscriber._id, {
          pppoePassword: await encryptPppoePassword(password),
        });
        updated++;
      }
    }

    if (updated > 0) {
      await ctx.db.insert("audit_logs", {
        userId: identity.tokenIdentifier,
        action: "encrypt_pppoe_credentials",
        resource: "subscriber",
        details: `Encrypted PPPoE passwords for ${updated} subscribers`,
        createdAt: new Date().toISOString(),
      });
    }

    return { updated, continueCursor: page.continueCursor, isDone: page.isDone };
  },
});

// ─── Update subscriber ────────────────────────────────────────────────────────
export const update = mutation({
  args: {
    id: v.id("subscribers"),
    name: v.optional(v.string()),
    email: v.optional(v.string()),
    phone: v.optional(v.string()),
    status: v.optional(
      v.union(
        v.literal("active"),
        v.literal("suspended"),
        v.literal("expired"),
        v.literal("pending"),
      ),
    ),
    connectionType: v.optional(
      v.union(v.literal("pppoe"), v.literal("hotspot"), v.literal("static")),
    ),
    packageId: v.optional(v.id("packages")),
    ipAddress: v.optional(v.string()),
    macAddress: v.optional(v.string()),
    monthlyFee: v.optional(v.number()),
    balance: v.optional(v.number()),
    address: v.optional(v.string()),
    notes: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const { identity, user } = await requireRole(ctx, ["support", "finance"]);

    const { id, ...fields } = args;

    const existing = await ctx.db.get(id);
    if (!existing) throw new Error("Subscriber not found");

    const hasFinancialChanges =
      (fields.monthlyFee !== undefined && fields.monthlyFee !== existing.monthlyFee) ||
      (fields.balance !== undefined && fields.balance !== existing.balance);
    const hasNonFinancialChanges = Object.entries(fields).some(
      ([field, value]) =>
        value !== undefined &&
        field !== "monthlyFee" &&
        field !== "balance" &&
        existing[field as keyof typeof existing] !== value,
    );
    if (
      user.role !== "admin" &&
      ((user.role === "support" && hasFinancialChanges) ||
        (user.role === "finance" && hasNonFinancialChanges))
    ) {
      throw new Error("Insufficient permissions");
    }

    // Remove undefined values
    const updates = Object.fromEntries(
      Object.entries(fields).filter(([, v]) => v !== undefined),
    ) as Partial<typeof fields>;

    await ctx.db.patch(id, updates);

    await ctx.db.insert("audit_logs", {
      userId: identity.tokenIdentifier,
      action: "update",
      resource: "subscriber",
      resourceId: id,
      details: `Updated subscriber fields: ${Object.keys(updates).join(", ")}`,
      createdAt: new Date().toISOString(),
    });
  },
});

// ─── Update status (bulk-friendly) ────────────────────────────────────────────
export const updateStatus = mutation({
  args: {
    ids: v.array(v.id("subscribers")),
    status: v.union(
      v.literal("active"),
      v.literal("suspended"),
      v.literal("expired"),
      v.literal("pending"),
    ),
  },
  handler: async (ctx, args) => {
    const { identity } = await requireRole(ctx, ["support"]);

    for (const id of args.ids) {
      await ctx.db.patch(id, { status: args.status });
    }

    await ctx.db.insert("audit_logs", {
      userId: identity.tokenIdentifier,
      action: "bulk_status_update",
      resource: "subscriber",
      details: `Updated ${args.ids.length} subscribers to status: ${args.status}`,
      createdAt: new Date().toISOString(),
    });
  },
});

// ─── Delete subscriber ────────────────────────────────────────────────────────
export const remove = mutation({
  args: { id: v.id("subscribers") },
  handler: async (ctx, args) => {
    const { identity } = await requireRole(ctx, ["support"]);

    const sub = await ctx.db.get(args.id);
    await ctx.db.delete(args.id);

    await ctx.db.insert("audit_logs", {
      userId: identity.tokenIdentifier,
      action: "delete",
      resource: "subscriber",
      resourceId: args.id,
      details: `Deleted subscriber: ${sub?.name ?? "Unknown"}`,
      createdAt: new Date().toISOString(),
    });
  },
});
