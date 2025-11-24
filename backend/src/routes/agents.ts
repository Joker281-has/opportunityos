import { Router, Request, Response } from "express";
import {
  cancelAgentJob,
  getAgentJobDetail,
  listAgentJobs,
  queueAgentJob,
} from "../services/agents";

const router = Router();

router.post("/jobs", async (req: Request, res: Response) => {
  try {
    const { userId, opportunityId, communityOpportunityId } = req.body ?? {};
    if (!userId || typeof userId !== "string") {
      return res.status(400).json({ error: "userId is required" });
    }

    const detail = await queueAgentJob({
      userId,
      opportunityId: typeof opportunityId === "string" ? opportunityId : undefined,
      communityOpportunityId: typeof communityOpportunityId === "string" ? communityOpportunityId : undefined,
    });

    res.status(201).json(detail);
  } catch (error) {
    console.error("[Agents] Failed to queue job", error);
    const message = (error as Error)?.message ?? "Failed to queue agent job";
    res.status(400).json({ error: message });
  }
});

router.get("/jobs", async (req: Request, res: Response) => {
  try {
    const userId = typeof req.query.userId === "string" ? (req.query.userId as string) : undefined;
    if (!userId) {
      return res.status(400).json({ error: "userId query parameter is required" });
    }

    const jobs = await listAgentJobs(userId);
    res.json({ jobs });
  } catch (error) {
    console.error("[Agents] Failed to list jobs", error);
    res.status(500).json({ error: "Failed to load agent jobs" });
  }
});

router.get("/jobs/:id", async (req: Request, res: Response) => {
  try {
    const detail = await getAgentJobDetail(req.params.id);
    if (!detail) {
      return res.status(404).json({ error: "Agent job not found" });
    }

    res.json(detail);
  } catch (error) {
    console.error("[Agents] Failed to load job detail", error);
    res.status(500).json({ error: "Failed to load agent job" });
  }
});

router.post("/jobs/:id/cancel", async (req: Request, res: Response) => {
  try {
    const job = await cancelAgentJob(req.params.id);
    if (!job) {
      return res.status(404).json({ error: "Agent job not found" });
    }

    res.json({ job });
  } catch (error) {
    console.error("[Agents] Failed to cancel job", error);
    res.status(500).json({ error: "Failed to cancel agent job" });
  }
});

export default router;
