import { Router, Request, Response } from "express";
import {
  runMultiAgentWorkflow,
  getMultiAgentSafetySnapshot,
  getMultiAgentWorkflowPlanById,
} from "../services/multiAgent";

const router = Router();

router.post("/workflows", async (req: Request, res: Response) => {
  try {
    const { userId, opportunityId, communityOpportunityId } = req.body ?? {};
    if (!userId || typeof userId !== "string") {
      return res.status(400).json({ error: "userId is required" });
    }

    const plan = await runMultiAgentWorkflow({
      userId,
      opportunityId: typeof opportunityId === "string" ? opportunityId : undefined,
      communityOpportunityId:
        typeof communityOpportunityId === "string" ? communityOpportunityId : undefined,
    });

    res.status(201).json(plan);
  } catch (error) {
    console.error("[MultiAgent] Failed to run workflow", error);
    const message = (error as Error)?.message ?? "Failed to generate multi-agent workflow";
    res.status(400).json({ error: message });
  }
});

router.get("/safety", (_req: Request, res: Response) => {
  const snapshot = getMultiAgentSafetySnapshot();
  res.json(snapshot);
});

router.get("/workflows/:id", (req: Request, res: Response) => {
  const planId = req.params.id;
  const plan = getMultiAgentWorkflowPlanById(planId);
  if (!plan) {
    return res.status(404).json({ error: "Workflow plan not found" });
  }
  res.json(plan);
});

export default router;
