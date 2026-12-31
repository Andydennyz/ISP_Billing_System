import { v } from "convex/values";
import { internalMutation, internalQuery } from "./_generated/server";
import {
  decryptPppoePassword,
  encryptPppoePassword,
  isEncryptedPppoePassword,
} from "./credential_crypto";

export const findSubscriberByUsername = internalQuery({
  args: { username: v.string(), includeCredential: v.optional(v.boolean()) },
  handler: async (ctx, args) => {
    const matches = await ctx.db
      .query("subscribers")
      .withIndex("by_pppoe_username", (q) => q.eq("pppoeUsername", args.username))
      .take(2);
    if (matches.length !== 1) return null;
    const match = matches[0];
    const credential = args.includeCredential && match.pppoePassword
      ? await decryptPppoePassword(match.pppoePassword)
      : undefined;

    return {
      _id: match._id,
      pppoePassword: credential?.password,
      pppoePasswordNeedsEncryption: credential?.needsEncryption,
      status: match.status,
      connectionType: match.connectionType,
      ipAddress: match.ipAddress,
      packageId: match.packageId,
    };
  },
});

export const encryptLegacyPppoePassword = internalMutation({
  args: { subscriberId: v.id("subscribers"), expectedPassword: v.string() },
  handler: async (ctx, args) => {
    const subscriber = await ctx.db.get(args.subscriberId);
    if (
      !subscriber ||
      subscriber.pppoePassword !== args.expectedPassword ||
      isEncryptedPppoePassword(subscriber.pppoePassword)
    ) {
      return false;
    }

    await ctx.db.patch(subscriber._id, {
      pppoePassword: await encryptPppoePassword(args.expectedPassword),
    });
    return true;
  },
});

export const findRouterByNas = internalQuery({
  args: {
    serverId: v.id("network_servers"),
    nasIdentifier: v.optional(v.string()),
    nasIpAddress: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    if (args.nasIdentifier) {
      const router = await ctx.db
        .query("routers")
        .withIndex("by_nas_identifier", (q) => q.eq("nasIdentifier", args.nasIdentifier!))
        .first();
      return router?.serverId === args.serverId ? router : null;
    }
    if (args.nasIpAddress) {
      const routers = await ctx.db.query("routers").collect();
      return routers.find(
        (router) => router.ipAddress === args.nasIpAddress && router.serverId === args.serverId,
      ) ?? null;
    }
    return null;
  },
});

export const getPackage = internalQuery({
  args: { packageId: v.id("packages") },
  handler: async (ctx, args) => {
    return await ctx.db.get(args.packageId);
  },
});
