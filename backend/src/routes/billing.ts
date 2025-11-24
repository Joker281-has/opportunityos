import { Router, Request, Response } from "express";
import {
  cancelSubscription,
  createCheckoutSession,
  getAvailableProducts,
  getSubscriptionStatus,
  handleCheckoutWebhook,
} from "../services/billing";

const router = Router();

router.get("/products", async (_req: Request, res: Response) => {
  try {
    const products = await getAvailableProducts();
    res.json({ products });
  } catch (error) {
    console.error("[Billing] Failed to list products", error);
    res.status(500).json({ error: "Failed to list products" });
  }
});

router.post("/checkout", async (req: Request, res: Response) => {
  try {
    const { userId, productId } = req.body ?? {};
    if (!userId || !productId) {
      return res.status(400).json({ error: "userId and productId are required" });
    }

    const session = await createCheckoutSession(userId, productId);
    res.json(session);
  } catch (error) {
    console.error("[Billing] Failed to create checkout", error);
    res.status(500).json({ error: "Failed to create checkout" });
  }
});

router.post("/webhook", async (req: Request, res: Response) => {
  try {
    const { userId, productId } = req.body ?? {};
    if (!userId || !productId) {
      return res.status(400).json({ error: "userId and productId are required" });
    }

    const subscription = await handleCheckoutWebhook({ userId, productId });
    res.json({ subscription });
  } catch (error) {
    console.error("[Billing] Webhook handling failed", error);
    res.status(500).json({ error: "Webhook handling failed" });
  }
});

router.get("/status", async (req: Request, res: Response) => {
  try {
    const userId = (req.query.userId as string | undefined) ?? null;
    if (!userId) {
      return res.status(400).json({ error: "userId query parameter is required" });
    }

    const status = await getSubscriptionStatus(userId);
    res.json(status);
  } catch (error) {
    console.error("[Billing] Failed to fetch status", error);
    res.status(500).json({ error: "Failed to fetch subscription status" });
  }
});

router.post("/cancel", async (req: Request, res: Response) => {
  try {
    const { userId } = req.body ?? {};
    if (!userId) {
      return res.status(400).json({ error: "userId is required" });
    }

    const subscription = await cancelSubscription(userId);
    res.json({ subscription });
  } catch (error) {
    console.error("[Billing] Failed to cancel subscription", error);
    res.status(500).json({ error: "Failed to cancel subscription" });
  }
});

export default router;
