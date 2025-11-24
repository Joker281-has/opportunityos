import {
  appendAgentOutput,
  createAgentJob,
  getAgentJob,
  listAgentJobsForUser,
  listAgentOutputs,
  listQueuedAgentJobs,
  updateAgentJob,
  getCommunityOpportunityById,
  insertOpportunity,
  insertPlaybookWithSteps,
  getOpportunityDetailFromDb,
} from "./db";
import { generateUuid } from "./id";
import { getOpportunityDetail } from "./opportunityGenerator";
import type {
  AgentJob,
  AgentJobStatus,
  AgentOutput,
  Difficulty,
  OpportunityInsert,
  PlaybookInsert,
  PlaybookStepInsert,
} from "../types";

export interface AgentJobDetail {
  job: AgentJob;
  outputs: AgentOutput[];
}

const FINAL_STATUSES: AgentJobStatus[] = ["success", "failed", "canceled"];
const promotionCache = new Map<string, string>();

const appendLogEntry = (existing: string | undefined, message: string): string => {
  const timestamp = new Date().toISOString();
  const entry = `[${timestamp}] ${message}`;
  if (!existing || existing.trim().length === 0) {
    return entry;
  }
  return `${existing.trim()}\n${entry}`;
};

const difficultyFromCommunity = (value: number | null | undefined): Difficulty => {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    return "medium";
  }
  if (value <= 2) {
    return "low";
  }
  if (value >= 4) {
    return "high";
  }
  return "medium";
};

const estimateHoursFromSteps = (steps: string[]): number => {
  if (steps.length === 0) {
    return 12;
  }
  return Math.min(steps.length * 6, 60);
};

const promoteCommunityOpportunity = async (userId: string, communityId: string): Promise<string> => {
  const cacheKey = `${userId}:${communityId}`;
  const cached = promotionCache.get(cacheKey);
  if (cached) {
    return cached;
  }

  const opportunity = await getCommunityOpportunityById(communityId);
  if (!opportunity) {
    throw new Error("Community opportunity not found");
  }

  const opportunityId = generateUuid();
  const playbookId = generateUuid();

  const payload: OpportunityInsert = {
    id: opportunityId,
    userId,
    title: opportunity.title,
    description: opportunity.description,
    category: "Community",
    difficulty: difficultyFromCommunity(opportunity.difficulty),
    estimatedTimeHours: estimateHoursFromSteps(opportunity.steps),
    estimatedCost:
      typeof opportunity.roi === "number" && Number.isFinite(opportunity.roi)
        ? Math.max(0, Math.round(opportunity.roi * 150))
        : null,
    vectorEmbedding: null,
  };

  await insertOpportunity(payload);

  const playbook: PlaybookInsert = {
    id: playbookId,
    opportunityId,
    title: `Community Playbook: ${opportunity.title}`,
    summary: opportunity.description,
  };

  const steps: PlaybookStepInsert[] = opportunity.steps.map((content, index) => ({
    id: generateUuid(),
    playbookId,
    stepNumber: index + 1,
    content,
  }));

  await insertPlaybookWithSteps(playbook, steps);

  promotionCache.set(cacheKey, opportunityId);
  return opportunityId;
};

const buildContextOutput = (detail: Awaited<ReturnType<typeof getOpportunityDetailFromDb>>): Record<string, unknown> => {
  if (!detail) {
    return {};
  }

  const { opportunity, playbook, steps } = detail;

  return {
    title: opportunity.title,
    description: opportunity.description,
    difficulty: opportunity.difficulty,
    estimatedTimeHours: opportunity.estimatedTimeHours,
    estimatedCost: opportunity.estimatedCost,
    playbookSummary: playbook.summary,
    steps: steps.map((step) => ({ number: step.stepNumber, content: step.content })),
  };
};

const effortBand = (hours: number): string => {
  if (hours <= 10) {
    return "quick-win";
  }
  if (hours <= 30) {
    return "focused-sprint";
  }
  return "multi-phase";
};

const buildAnalysisOutput = (detail: Awaited<ReturnType<typeof getOpportunityDetailFromDb>>): Record<string, unknown> => {
  if (!detail) {
    return {};
  }

  const { opportunity, steps } = detail;
  const totalSteps = steps.length;
  const focus = steps.slice(0, 3).map((step) => step.content);
  const cost = opportunity.estimatedCost ?? 0;
  const riskScore = Math.min(100, Math.round(totalSteps * 8 + opportunity.estimatedTimeHours * 1.5 + cost / 25));

  return {
    stepCount: totalSteps,
    effortProfile: {
      band: effortBand(opportunity.estimatedTimeHours),
      suggestedCadence: totalSteps <= 4 ? "daily" : totalSteps <= 8 ? "twice-weekly" : "weekly",
    },
    riskSignals: [
      opportunity.difficulty === "high" ? "High difficulty requires executive oversight" : "Difficulty manageable with focused execution",
      cost > 0 ? `Manage a budget envelope near $${cost}` : "Minimal upfront spend expected",
    ],
    leveragePoints: focus,
    momentumScore: Math.max(40, Math.min(95, 60 + totalSteps * 3)),
  };
};

const buildNextActionsOutput = (
  detail: Awaited<ReturnType<typeof getOpportunityDetailFromDb>>,
  userId: string
): Record<string, unknown> => {
  if (!detail) {
    return {};
  }

  const { opportunity, steps } = detail;

  const kickoffChecklist = steps.slice(0, 3).map((step, index) => ({
    sequence: index + 1,
    action: step.content,
    owner: userId,
    expectedOutcome: index === 0 ? "Confirm positioning" : index === 1 ? "Produce core asset" : "Ship first iteration",
  }));

  const followUps = steps.slice(3, 6).map((step) => `Stretch: ${step}`);

  return {
    kickoffChecklist,
    followUps,
    successMetrics: {
      launchReadinessPercent: Math.min(95, 40 + steps.length * 6),
      estimatedBreakEvenDays: Math.max(14, Math.round(opportunity.estimatedTimeHours / 1.5)),
    },
  };
};

const isFinalStatus = (status: AgentJobStatus): boolean => FINAL_STATUSES.includes(status);

const loadJobDetail = async (jobId: string): Promise<AgentJobDetail | null> => {
  const job = await getAgentJob(jobId);
  if (!job) {
    return null;
  }
  const outputs = await listAgentOutputs(jobId);
  return { job, outputs };
};

let workerRunning = false;

const processAgentQueue = async () => {
  if (workerRunning) {
    return;
  }

  workerRunning = true;

  try {
    while (true) {
      const [job] = await listQueuedAgentJobs(1);
      if (!job) {
        break;
      }

      await runAgentJob(job).catch((error) => {
        console.error("[AgentWorker] Job failure", error);
      });
    }
  } finally {
    workerRunning = false;
  }
};

const runAgentJob = async (job: AgentJob): Promise<void> => {
  let current = job;
  let logState = job.log ?? "";

  const pushUpdate = async (
    updates: Partial<{ status: AgentJobStatus; progress: number }>,
    message?: string
  ) => {
    if (message) {
      logState = appendLogEntry(logState, message);
    }
    const next = await updateAgentJob(current.id, {
      status: updates.status ?? current.status,
      progress: updates.progress ?? current.progress,
      log: logState,
    });
    if (next) {
      current = next;
    }
  };

  try {
    await pushUpdate({ status: "running", progress: Math.max(5, current.progress) }, "Worker picked up job");

    const detail = await getOpportunityDetailFromDb(current.opportunityId);
    if (!detail) {
      await pushUpdate({ status: "failed", progress: 100 }, "Opportunity detail missing for agent run");
      return;
    }

    await pushUpdate({ progress: 25 }, "Loaded opportunity context");

    const contextOutput = buildContextOutput(detail);
    await appendAgentOutput({ jobId: current.id, step: "context", output: contextOutput });
    await pushUpdate({ progress: 45 }, "Captured opportunity context");

    const analysisOutput = buildAnalysisOutput(detail);
    await appendAgentOutput({ jobId: current.id, step: "analysis", output: analysisOutput });
    await pushUpdate({ progress: 70 }, "Synthesised execution analysis");

    const nextActions = buildNextActionsOutput(detail, current.userId);
    await appendAgentOutput({ jobId: current.id, step: "next-actions", output: nextActions });
    await pushUpdate({ status: "success", progress: 100 }, "Agent run completed successfully");
  } catch (error) {
    console.error("[AgentWorker] Unhandled error", error);
    logState = appendLogEntry(logState, `Agent failed: ${(error as Error)?.message ?? "unknown"}`);
    await updateAgentJob(current.id, {
      status: "failed",
      progress: 100,
      log: logState,
    });
  }
};

const triggerAgentWorker = () => {
  void processAgentQueue();
};

export const queueAgentJob = async (input: {
  userId: string;
  opportunityId?: string;
  communityOpportunityId?: string;
}): Promise<AgentJobDetail> => {
  const { userId, opportunityId, communityOpportunityId } = input;
  if (!userId) {
    throw new Error("userId is required");
  }

  if (!opportunityId && !communityOpportunityId) {
    throw new Error("Either opportunityId or communityOpportunityId must be provided");
  }

  let targetOpportunityId = opportunityId ?? null;

  if (!targetOpportunityId && communityOpportunityId) {
    targetOpportunityId = await promoteCommunityOpportunity(userId, communityOpportunityId);
  }

  if (!targetOpportunityId) {
    throw new Error("Unable to resolve opportunity for agent run");
  }

  // Ensure the opportunity detail exists (generates playbook data if missing)
  try {
    await getOpportunityDetail(targetOpportunityId);
  } catch (error) {
    console.warn("[Agent] Failed to pre-load opportunity detail", error);
  }

  const initialLog = appendLogEntry("", "Job created");
  const job = await createAgentJob({ userId, opportunityId: targetOpportunityId, log: initialLog });
  triggerAgentWorker();

  const detail = await loadJobDetail(job.id);
  if (!detail) {
    throw new Error("Failed to load agent job after creation");
  }
  return detail;
};

export const getAgentJobDetail = async (jobId: string): Promise<AgentJobDetail | null> => {
  return loadJobDetail(jobId);
};

export const listAgentJobs = async (userId: string): Promise<AgentJob[]> => {
  return listAgentJobsForUser(userId);
};

export const cancelAgentJob = async (jobId: string): Promise<AgentJob | null> => {
  const job = await getAgentJob(jobId);
  if (!job) {
    return null;
  }

  if (isFinalStatus(job.status)) {
    return job;
  }

  const log = appendLogEntry(job.log, "Job canceled by user");
  return updateAgentJob(jobId, { status: "canceled", progress: 100, log });
};
