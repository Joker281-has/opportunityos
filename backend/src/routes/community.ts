import { Router, Request, Response } from "express";
import {
  createCommunityOpportunity,
  listCommunityOpportunities,
  getCommunityOpportunity,
  reviewOpportunity,
  toggleFollow,
  getSocialFeed,
} from "../services/marketplace";

const router = Router();

router.post("/opportunities", async (req: Request, res: Response) => {
  try {
    const { userId, title, description, steps, skills, roi, difficulty } = req.body ?? {};
    if (!userId || typeof userId !== "string") {
      return res.status(400).json({ error: "userId is required" });
    }

    const opportunity = await createCommunityOpportunity(userId, {
      title,
      description,
      steps,
      skills,
      roi,
      difficulty,
    });

    res.status(201).json({ opportunity });
  } catch (error) {
    console.error("[Community] Failed to create opportunity", error);
    const message = (error as Error).message || "Failed to create opportunity";
    res.status(500).json({ error: message });
  }
});

router.get("/opportunities", async (req: Request, res: Response) => {
  try {
    const filter = typeof req.query.filter === "string" ? (req.query.filter as string) : undefined;
    const viewerId = typeof req.query.viewerId === "string" ? (req.query.viewerId as string) : undefined;

    const filterLookup: Record<string, "trending" | "new" | "top-rated"> = {
      trending: "trending",
      new: "new",
      top: "top-rated",
      "top-rated": "top-rated",
    };

    const normalizedFilter = filter ? filterLookup[filter.toLowerCase()] : undefined;

    const listings = await listCommunityOpportunities({
      filter: normalizedFilter ?? "trending",
      viewerId,
    });

    res.json({ opportunities: listings });
  } catch (error) {
    console.error("[Community] Failed to list opportunities", error);
    res.status(500).json({ error: "Failed to load community opportunities" });
  }
});

router.get("/opportunities/:id", async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const viewerId = typeof req.query.viewerId === "string" ? (req.query.viewerId as string) : undefined;

    const detail = await getCommunityOpportunity(id, viewerId);
    if (!detail) {
      return res.status(404).json({ error: "Community opportunity not found" });
    }

    res.json(detail);
  } catch (error) {
    console.error("[Community] Failed to load opportunity detail", error);
    res.status(500).json({ error: "Failed to load opportunity detail" });
  }
});

router.post("/opportunities/:id/review", async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const { userId, rating, comment } = req.body ?? {};

    if (!userId || typeof userId !== "string") {
      return res.status(400).json({ error: "userId is required" });
    }

    if (rating === undefined) {
      return res.status(400).json({ error: "rating is required" });
    }

    const numericRating = Number.parseFloat(rating);
    if (!Number.isFinite(numericRating)) {
      return res.status(400).json({ error: "rating must be numeric" });
    }

    const result = await reviewOpportunity(userId, id, numericRating, comment);
    res.status(201).json(result);
  } catch (error) {
    console.error("[Community] Failed to submit review", error);
    res.status(500).json({ error: "Failed to submit review" });
  }
});

router.post("/follow/:userId", async (req: Request, res: Response) => {
  try {
    const { userId } = req.params;
    const { followerId } = req.body ?? {};

    if (!followerId || typeof followerId !== "string") {
      return res.status(400).json({ error: "followerId is required" });
    }

    const result = await toggleFollow(followerId, userId);
    res.json(result);
  } catch (error) {
    console.error("[Community] Failed to toggle follow", error);
    res.status(500).json({ error: "Failed to update follow state" });
  }
});

router.get("/social", async (req: Request, res: Response) => {
  try {
    const viewerId = typeof req.query.viewerId === "string" ? (req.query.viewerId as string) : undefined;
    if (!viewerId) {
      return res.status(400).json({ error: "viewerId is required" });
    }

    const snapshot = await getSocialFeed(viewerId);
    res.json(snapshot);
  } catch (error) {
    console.error("[Community] Failed to load social feed", error);
    res.status(500).json({ error: "Failed to load social feed" });
  }
});

export default router;
