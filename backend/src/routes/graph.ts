import { Router, Request, Response } from "express";
import { buildOpportunityGraphForUser } from "../services/graph";

const router = Router();

router.get("/user/:userId", async (req: Request, res: Response) => {
  const { userId } = req.params;

  if (!userId) {
    return res.status(400).json({ error: "userId is required" });
  }

  try {
    const graph = await buildOpportunityGraphForUser(userId);
    res.json(graph);
  } catch (error) {
    console.error(`Failed to build opportunity graph for ${userId}`, error);
    res.status(500).json({ error: "Failed to build opportunity graph" });
  }
});

export default router;
