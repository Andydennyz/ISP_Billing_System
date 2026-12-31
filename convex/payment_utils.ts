import { ConvexError } from "convex/values";
import type { Id } from "./_generated/dataModel.d.ts";
import type { MutationCtx } from "./_generated/server";

export function normalizeKenyanPhone(value: string) {
  const digits = value.replace(/[^\d]/g, "");
  const normalized = digits.startsWith("0")
    ? `254${digits.slice(1)}`
    : digits.startsWith("254")
      ? digits
      : `254${digits}`;
  if (!/^254[17]\d{8}$/.test(normalized)) {
    throw new ConvexError({
      code: "BAD_REQUEST",
      message:
        "Enter a valid Kenyan M-Pesa phone number in your contact details",
    });
  }
  return normalized;
}

export async function hasActiveMpesaPayment(
  ctx: MutationCtx,
  invoiceId: Id<"invoices">,
) {
  const [initiated, pending] = await Promise.all([
    ctx.db
      .query("mpesa_payment_requests")
      .withIndex("by_invoice_and_status", (q) =>
        q.eq("invoiceId", invoiceId).eq("status", "initiated"),
      )
      .first(),
    ctx.db
      .query("mpesa_payment_requests")
      .withIndex("by_invoice_and_status", (q) =>
        q.eq("invoiceId", invoiceId).eq("status", "pending"),
      )
      .first(),
  ]);
  return Boolean(initiated || pending);
}
