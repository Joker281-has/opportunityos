import { Router, Request, Response } from "express";
import {
  getOpportunityFeed,
  getOpportunityDetail,
} from "../services/opportunityGenerator";
import { getAffiliateLinksByOpportunity } from "../services/db";

const router = Router();

router.get("/feed", async (req: Request, res: Response) => {
  try {
    const userId = req.query.userId as string | undefined;

    if (!userId) {
      return res.status(400).json({ error: "userId query parameter is required" });
    }

    const opportunities = await getOpportunityFeed(userId);
    res.json({ opportunities });
  } catch (error) {
    console.error("Failed to fetch opportunity feed", error);
    res.status(500).json({ error: "Failed to fetch opportunity feed" });
  }
});

router.get("/:id/affiliate", async (req: Request, res: Response) => {
  try {
    const opportunityId = req.params.id;
    const links = await getAffiliateLinksByOpportunity(opportunityId);
    res.json({ links });
  } catch (error) {
    console.error("Failed to fetch affiliate links", error);
    res.status(500).json({ error: "Failed to fetch affiliate links" });
  }
});

router.get("/:id", async (req: Request, res: Response) => {
  try {
    const opportunityId = req.params.id;
    const detail = await getOpportunityDetail(opportunityId);
    res.json(detail);
  } catch (error) {
    console.error("Failed to fetch opportunity detail", error);
    const message = (error as Error).message;
    if (message === "Opportunity not found") {
      res.status(404).json({ error: message });
      return;
    }

    res.status(500).json({ error: "Failed to fetch opportunity detail" });
  }
});

export default router;
