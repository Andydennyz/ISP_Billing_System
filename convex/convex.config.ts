import { defineApp } from "convex/server";
import { v } from "convex/values";

export default defineApp({
  env: {
    PPPOE_CREDENTIAL_KEY: v.string(),
    MPESA_CONSUMER_KEY: v.optional(v.string()),
    MPESA_CONSUMER_SECRET: v.optional(v.string()),
    MPESA_SHORTCODE: v.optional(v.string()),
    MPESA_PASSKEY: v.optional(v.string()),
    MPESA_ENV: v.optional(
      v.union(v.literal("sandbox"), v.literal("production")),
    ),
    MPESA_TRANSACTION_TYPE: v.optional(
      v.union(
        v.literal("CustomerPayBillOnline"),
        v.literal("CustomerBuyGoodsOnline"),
      ),
    ),
  },
});
