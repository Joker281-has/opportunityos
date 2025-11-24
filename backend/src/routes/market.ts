import { Router, Request, Response } from "express";
import { getMarketPulseSummary, ingestNewOpportunities } from "../services/marketIntel";

const router = Router();

router.get("/recent", async (_req: Request, res: Response) => {
  try {
    const summary = await getMarketPulseSummary();
    res.json(summary);
  } catch (error) {
    console.error("[Market] Failed to fetch recent market intelligence", error);
    res.status(500).json({ error: "Failed to fetch market intelligence" });
  }
});

router.post("/ingest", async (_req: Request, res: Response) => {
  try {
    const created = await ingestNewOpportunities();
    res.json({ created });
  } catch (error) {
    console.error("[Market] Ingestion failed", error);
    res.status(500).json({ error: "Failed to ingest market intelligence" });
  }
});

export default router;
