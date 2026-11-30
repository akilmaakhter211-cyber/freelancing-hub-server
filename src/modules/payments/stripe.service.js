import Stripe from "stripe";
import { env } from "../../config/env.js";
import { ApiError } from "../../utils/api-error.js";

export function isStripeTestKey(secretKey) {
  return typeof secretKey === "string" && secretKey.startsWith("sk_test_");
}

export function getStripeClient() {
  if (!env.stripe.secretKey) {
    throw new ApiError(503, "Stripe test payments are not configured");
  }
  if (!isStripeTestKey(env.stripe.secretKey)) {
    throw new ApiError(503, "Milestone payments are restricted to Stripe test mode");
  }

  return new Stripe(env.stripe.secretKey);
}

export function constructStripeEvent(rawBody, signature) {
  if (!env.stripe.webhookSecret) {
    throw new ApiError(503, "Stripe webhook verification is not configured");
  }
  return verifyStripeSignature(
    rawBody,
    signature,
    env.stripe.webhookSecret,
    getStripeClient()
  );
}

export function verifyStripeSignature(
  rawBody,
  signature,
  webhookSecret,
  stripeClient
) {
  if (!webhookSecret) {
    throw new ApiError(503, "Stripe webhook verification is not configured");
  }
  if (!signature || !Buffer.isBuffer(rawBody)) {
    throw new ApiError(400, "A signed Stripe webhook request is required");
  }

  try {
    return stripeClient.webhooks.constructEvent(rawBody, signature, webhookSecret);
  } catch (error) {
    if (error instanceof ApiError) {
      throw error;
    }
    throw new ApiError(400, "Stripe webhook signature is invalid");
  }
}
