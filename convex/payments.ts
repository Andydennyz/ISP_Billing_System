import { ConvexError, v } from "convex/values";
import { action, internalAction } from "./_generated/server";
import { env } from "./_generated/server";
import { internal } from "./_generated/api";
import { normalizeKenyanPhone } from "./payment_utils";

type JsonRecord = Record<string, unknown>;
type PaymentStatus = "pending" | "completed" | "failed";

type MpesaConfig = {
  consumerKey: string;
  consumerSecret: string;
  shortcode: string;
  passkey: string;
  environment: "sandbox" | "production";
  transactionType: "CustomerPayBillOnline" | "CustomerBuyGoodsOnline";
  baseUrl: string;
};

function asRecord(value: unknown): JsonRecord | null {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as JsonRecord)
    : null;
}

function asString(value: unknown): string | undefined {
  if (typeof value === "string") return value;
  if (typeof value === "number" && Number.isFinite(value)) return String(value);
  return undefined;
}

function getMpesaConfig(): MpesaConfig {
  const {
    MPESA_CONSUMER_KEY,
    MPESA_CONSUMER_SECRET,
    MPESA_SHORTCODE,
    MPESA_PASSKEY,
  } = env;
  if (
    !MPESA_CONSUMER_KEY ||
    !MPESA_CONSUMER_SECRET ||
    !MPESA_SHORTCODE ||
    !MPESA_PASSKEY
  ) {
    throw new ConvexError({
      code: "FAILED_PRECONDITION",
      message: "M-Pesa online payments are not configured on this deployment",
    });
  }
  if (!/^\d{1,10}$/.test(MPESA_SHORTCODE)) {
    throw new ConvexError({
      code: "FAILED_PRECONDITION",
      message: "MPESA_SHORTCODE must be numeric",
    });
  }

  const environment = env.MPESA_ENV ?? "sandbox";
  return {
    consumerKey: MPESA_CONSUMER_KEY,
    consumerSecret: MPESA_CONSUMER_SECRET,
    shortcode: MPESA_SHORTCODE,
    passkey: MPESA_PASSKEY,
    environment,
    transactionType: env.MPESA_TRANSACTION_TYPE ?? "CustomerPayBillOnline",
    baseUrl:
      environment === "production"
        ? "https://api.safaricom.co.ke"
        : "https://sandbox.safaricom.co.ke",
  };
}

function createTimestamp() {
  const eastAfricaNow = new Date(Date.now() + 3 * 60 * 60 * 1000);
  return eastAfricaNow
    .toISOString()
    .replace(/[-:TZ.]/g, "")
    .slice(0, 14);
}

async function readJsonResponse(
  response: Response,
  serviceName: string,
): Promise<JsonRecord> {
  let payload: unknown;
  try {
    payload = await response.json();
  } catch {
    throw new ConvexError({
      code: "BAD_GATEWAY",
      message: `${serviceName} returned an unreadable response`,
    });
  }
  const record = asRecord(payload);
  if (!record) {
    throw new ConvexError({
      code: "BAD_GATEWAY",
      message: `${serviceName} returned an invalid response`,
    });
  }
  return record;
}

async function getAccessToken(config: MpesaConfig) {
  let response: Response;
  try {
    response = await fetch(
      `${config.baseUrl}/oauth/v1/generate?grant_type=client_credentials`,
      {
        headers: {
          Authorization: `Basic ${btoa(`${config.consumerKey}:${config.consumerSecret}`)}`,
        },
      },
    );
  } catch {
    throw new ConvexError({
      code: "UNAVAILABLE",
      message: "Could not connect to the M-Pesa service",
    });
  }

  const payload = await readJsonResponse(response, "M-Pesa authentication");
  const token = asString(payload.access_token);
  if (!response.ok || !token) {
    const description =
      asString(payload.error_description) ?? "M-Pesa authentication failed";
    throw new ConvexError({ code: "BAD_GATEWAY", message: description });
  }
  return token;
}

async function queryDarajaStatus(
  config: MpesaConfig,
  checkoutRequestId: string,
  shortcode: string,
  environment: MpesaConfig["environment"],
) {
  if (config.shortcode !== shortcode || config.environment !== environment) {
    throw new ConvexError({
      code: "FAILED_PRECONDITION",
      message:
        "The M-Pesa configuration changed while this payment was pending",
    });
  }

  const accessToken = await getAccessToken(config);
  const timestamp = createTimestamp();
  let response: Response;
  try {
    response = await fetch(`${config.baseUrl}/mpesa/stkpushquery/v1/query`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${accessToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        BusinessShortCode: shortcode,
        Password: btoa(`${shortcode}${config.passkey}${timestamp}`),
        Timestamp: timestamp,
        CheckoutRequestID: checkoutRequestId,
      }),
    });
  } catch {
    throw new ConvexError({
      code: "UNAVAILABLE",
      message: "Could not verify the M-Pesa payment status",
    });
  }

  const payload = await readJsonResponse(
    response,
    "M-Pesa payment verification",
  );
  if (!response.ok || String(payload.ResponseCode ?? "") !== "0") {
    const description =
      asString(payload.errorMessage) ??
      asString(payload.ResponseDescription) ??
      "M-Pesa could not verify this payment yet";
    throw new ConvexError({ code: "BAD_GATEWAY", message: description });
  }

  const resultCode = asString(payload.ResultCode);
  if (resultCode === undefined) {
    throw new ConvexError({
      code: "UNAVAILABLE",
      message: "M-Pesa has not returned a final payment status yet",
    });
  }
  return {
    resultCode,
    resultDesc:
      asString(payload.ResultDesc) ?? "M-Pesa returned a final payment status",
  };
}

export const startMpesaPayment = action({
  args: { invoiceId: v.id("invoices") },
  handler: async (ctx, args): Promise<{ status: "pending" }> => {
    const identity = await ctx.auth.getUserIdentity();
    if (!identity) {
      throw new ConvexError({
        code: "UNAUTHENTICATED",
        message: "Sign in to pay an invoice",
      });
    }
    const config = getMpesaConfig();
    const attempt = await ctx.runMutation(
      internal.payment_helpers.createPaymentAttempt,
      {
        tokenIdentifier: identity.tokenIdentifier,
        invoiceId: args.invoiceId,
        shortcode: config.shortcode,
        environment: config.environment,
      },
    );
    let accessToken: string;
    try {
      accessToken = await getAccessToken(config);
    } catch (error) {
      await ctx.runMutation(internal.payment_helpers.failInitiation, {
        paymentRequestId: attempt.paymentRequestId,
        resultDesc:
          "M-Pesa authentication failed before the payment request was sent",
      });
      throw error;
    }

    const timestamp = createTimestamp();
    const callbackURL = `${env.CONVEX_SITE_URL}/api/payments/mpesa/callback`;
    let response: Response;
    try {
      response = await fetch(
        `${config.baseUrl}/mpesa/stkpush/v1/processrequest`,
        {
          method: "POST",
          headers: {
            Authorization: `Bearer ${accessToken}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            BusinessShortCode: config.shortcode,
            Password: btoa(`${config.shortcode}${config.passkey}${timestamp}`),
            Timestamp: timestamp,
            TransactionType: config.transactionType,
            Amount: attempt.amount,
            PartyA: attempt.phone,
            PartyB: config.shortcode,
            PhoneNumber: attempt.phone,
            CallBackURL: callbackURL,
            AccountReference: attempt.invoiceNumber.slice(0, 12),
            TransactionDesc: "ISP invoice",
          }),
        },
      );
    } catch {
      throw new ConvexError({
        code: "UNAVAILABLE",
        message:
          "Could not confirm whether M-Pesa accepted the request. Do not retry yet; contact billing support.",
      });
    }

    const payload = await readJsonResponse(response, "M-Pesa STK Push");
    const responseCode = asString(payload.ResponseCode);
    if (!response.ok || responseCode !== "0") {
      const description =
        asString(payload.errorMessage) ??
        asString(payload.ResponseDescription) ??
        "M-Pesa did not accept the payment request";
      await ctx.runMutation(internal.payment_helpers.failInitiation, {
        paymentRequestId: attempt.paymentRequestId,
        resultCode: responseCode,
        resultDesc: description,
      });
      throw new ConvexError({ code: "BAD_GATEWAY", message: description });
    }

    const merchantRequestId = asString(payload.MerchantRequestID);
    const checkoutRequestId = asString(payload.CheckoutRequestID);
    if (!merchantRequestId || !checkoutRequestId) {
      throw new ConvexError({
        code: "BAD_GATEWAY",
        message:
          "M-Pesa accepted the request but did not return tracking IDs. Contact billing support before retrying.",
      });
    }
    await ctx.runMutation(internal.payment_helpers.saveCheckoutRequest, {
      paymentRequestId: attempt.paymentRequestId,
      merchantRequestId,
      checkoutRequestId,
    });
    return { status: "pending" };
  },
});

export const refreshMpesaPayment = action({
  args: { paymentRequestId: v.id("mpesa_payment_requests") },
  handler: async (ctx, args): Promise<{ status: PaymentStatus }> => {
    const identity = await ctx.auth.getUserIdentity();
    if (!identity) {
      throw new ConvexError({
        code: "UNAUTHENTICATED",
        message: "Sign in to check payment status",
      });
    }
    const request = await ctx.runQuery(
      internal.payment_helpers.getOwnedRequest,
      {
        tokenIdentifier: identity.tokenIdentifier,
        paymentRequestId: args.paymentRequestId,
      },
    );
    if (request.status === "completed" || request.status === "failed") {
      return { status: request.status };
    }
    if (!request.checkoutRequestId) {
      throw new ConvexError({
        code: "FAILED_PRECONDITION",
        message:
          "M-Pesa has not returned a payment tracking ID yet. Contact billing support if the prompt did not arrive.",
      });
    }

    const status = await queryDarajaStatus(
      getMpesaConfig(),
      request.checkoutRequestId,
      request.shortcode,
      request.environment,
    );
    if (status.resultCode === "0") {
      await ctx.runMutation(internal.payment_helpers.completeVerifiedPayment, {
        checkoutRequestId: request.checkoutRequestId,
        resultCode: status.resultCode,
        resultDesc: status.resultDesc,
      });
      return { status: "completed" };
    }
    await ctx.runMutation(internal.payment_helpers.failVerifiedPayment, {
      checkoutRequestId: request.checkoutRequestId,
      resultCode: status.resultCode,
      resultDesc: status.resultDesc,
    });
    return { status: "failed" };
  },
});

export const processDarajaCallback = internalAction({
  args: {
    checkoutRequestId: v.string(),
    metadata: v.array(
      v.object({
        name: v.string(),
        value: v.optional(v.union(v.string(), v.number())),
      }),
    ),
  },
  handler: async (ctx, args): Promise<{ status: "completed" | "failed" }> => {
    const request = await ctx.runQuery(
      internal.payment_helpers.getRequestByCheckoutId,
      {
        checkoutRequestId: args.checkoutRequestId,
      },
    );
    if (!request) {
      throw new ConvexError({
        code: "NOT_FOUND",
        message: "Unknown M-Pesa checkout request",
      });
    }
    if (request.status === "completed") return { status: "completed" };

    const status = await queryDarajaStatus(
      getMpesaConfig(),
      args.checkoutRequestId,
      request.shortcode,
      request.environment,
    );
    if (status.resultCode === "0") {
      const metadata = new Map(
        args.metadata.map((item) => [item.name, item.value]),
      );
      const amount = metadata.get("Amount");
      if (amount !== undefined && Number(amount) !== request.amount) {
        throw new ConvexError({
          code: "BAD_REQUEST",
          message: "M-Pesa callback amount did not match the invoice",
        });
      }
      const phone = metadata.get("PhoneNumber");
      if (
        phone !== undefined &&
        normalizeKenyanPhone(String(phone)) !== request.phone
      ) {
        throw new ConvexError({
          code: "BAD_REQUEST",
          message:
            "M-Pesa callback phone number did not match the payment request",
        });
      }
      const receiptNumber = metadata.get("MpesaReceiptNumber");
      await ctx.runMutation(internal.payment_helpers.completeVerifiedPayment, {
        checkoutRequestId: args.checkoutRequestId,
        resultCode: status.resultCode,
        resultDesc: status.resultDesc,
        receiptNumber:
          typeof receiptNumber === "string" ? receiptNumber : undefined,
      });
      return { status: "completed" };
    }

    await ctx.runMutation(internal.payment_helpers.failVerifiedPayment, {
      checkoutRequestId: args.checkoutRequestId,
      resultCode: status.resultCode,
      resultDesc: status.resultDesc,
    });
    return { status: "failed" };
  },
});
