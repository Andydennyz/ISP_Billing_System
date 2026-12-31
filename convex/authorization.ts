import { ConvexError } from "convex/values";
import type { MutationCtx, QueryCtx } from "./_generated/server";

export type AppRole = "admin" | "operator" | "finance" | "support" | "staff";
type AuthCtx = QueryCtx | MutationCtx;

export async function requireRole(
  ctx: AuthCtx,
  allowedRoles: readonly Exclude<AppRole, "admin">[] = [],
) {
  const identity = await ctx.auth.getUserIdentity();
  if (!identity) {
    throw new ConvexError({ code: "UNAUTHENTICATED", message: "Not authenticated" });
  }

  const user = await ctx.db
    .query("users")
    .withIndex("by_token", (q) => q.eq("tokenIdentifier", identity.tokenIdentifier))
    .unique();
  if (!user) {
    throw new ConvexError({ code: "FORBIDDEN", message: "User is not registered" });
  }

  if (user.role !== "admin" && (!user.role || !allowedRoles.includes(user.role))) {
    throw new ConvexError({ code: "FORBIDDEN", message: "Insufficient permissions" });
  }

  return { identity, user };
}

export async function requireAdmin(ctx: AuthCtx) {
  const { identity, user } = await requireRole(ctx);
  if (user.role !== "admin") {
    throw new ConvexError({ code: "FORBIDDEN", message: "Administrator access required" });
  }
  return { identity, user };
}
