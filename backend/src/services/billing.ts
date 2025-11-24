import {
  getProductById,
  getSubscriptionByUser,
  insertRevenueEvent,
  listProducts,
  upsertSubscriptionRecord,
  updateSubscriptionStatus,
} from "./db";
import { generateUuid } from "./id";
import { Product, Subscription } from "../types";

const env = (globalThis as unknown as { process?: { env?: Record<string, string | undefined> } })
  ?.process?.env ?? {};

const BILLING_BASE_URL = env.BILLING_BASE_URL ?? "https://checkout.opportunityos.local";

const getRenewalDate = (product: Product): string | null => {
  const now = new Date();

  switch (product.interval) {
    case "monthly": {
      const clone = new Date(now);
      clone.setUTCMonth(clone.getUTCMonth() + 1);
      return clone.toISOString();
    }
    case "yearly": {
      const clone = new Date(now);
      clone.setUTCFullYear(clone.getUTCFullYear() + 1);
      return clone.toISOString();
    }
    case "one-time":
    default:
      return null;
  }
};

export const getAvailableProducts = async (): Promise<Product[]> => {
  return listProducts();
};

export const createCheckoutSession = async (
  userId: string,
  productId: string
): Promise<{ url: string; product: Product }> => {
  const product = await getProductById(productId);
  if (!product) {
    throw new Error("Product not found");
  }

  const token = generateUuid();
  const url = `${BILLING_BASE_URL}/checkout?user=${encodeURIComponent(userId)}&product=${encodeURIComponent(
    productId
  )}&session=${token}`;

  return { url, product };
};

export const activateSubscription = async (
  userId: string,
  productId: string
): Promise<Subscription> => {
  const product = await getProductById(productId);
  if (!product) {
    throw new Error("Product not found");
  }

  const renewsAt = getRenewalDate(product);
  const subscription = await upsertSubscriptionRecord({
    userId,
    productId,
    status: "active",
    renewsAt,
  });

  await insertRevenueEvent({
    userId,
    opportunityId: null,
    amountCents: product.priceCents,
    type: "subscription",
  });

  return subscription;
};

export const cancelSubscription = async (userId: string): Promise<Subscription | null> => {
  return updateSubscriptionStatus(userId, "canceled", null);
};

export const getSubscriptionStatus = async (
  userId: string
): Promise<{ status: Subscription["status"]; subscription: Subscription | null }> => {
  const subscription = await getSubscriptionByUser(userId);
  return {
    status: subscription?.status ?? "canceled",
    subscription,
  };
};

export const isProUser = async (userId: string): Promise<boolean> => {
  const { subscription } = await getSubscriptionStatus(userId);
  return subscription?.status === "active";
};

export const handleCheckoutWebhook = async (payload: {
  userId: string;
  productId: string;
}): Promise<Subscription> => {
  return activateSubscription(payload.userId, payload.productId);
};
