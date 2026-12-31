import { defineApp } from "convex/server";
import { v } from "convex/values";

export default defineApp({
  env: {
    PPPOE_CREDENTIAL_KEY: v.string(),
  },
});
