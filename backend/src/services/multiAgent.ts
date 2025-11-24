import { createHash, randomUUID } from "node:crypto";
import { getOpportunityDetailFromDb, getCommunityOpportunityById } from "./db";
import type { Difficulty } from "../types";

interface MultiAgentWorkflowInput {
  userId: string;
  opportunityId?: string;
  communityOpportunityId?: string;
}

export interface MultiAgentSegmentPlan {
  id: string;
  label: string;
  focusSteps: string[];
  sharedInsights: string[];
  handoff: string;
}

export interface MultiAgentWorkflowPlan {
  planId: string;
  generatedAt: string;
  userId: string;
  opportunityId: string;
  source: "existing" | "community";
  summary: string;
  segments: MultiAgentSegmentPlan[];
  collaborationNotes: string[];
  combinedDeliverable: {
    executiveSummary: string;
    recommendedTimeline: Array<{ phase: string; durationHours: number }>;
    sharedArtifacts: Array<{ title: string; description: string }>;
  };
}

interface OpportunityContext {
  opportunityId: string;
  source: "existing" | "community";
  title: string;
  summary: string;
  difficulty: Difficulty;
  steps: string[];
  fallbackTriggered: boolean;
}

const multiAgentHistory: MultiAgentWorkflowPlan[] = [];

const sanitizeSteps = (steps: string[]): string[] => steps.map((step) => step.trim()).filter((step) => step.length > 0);

const ensureSteps = (steps: string[], fallback: string): { steps: string[]; fallbackUsed: boolean } => {
  const cleaned = sanitizeSteps(steps);
  if (cleaned.length > 0) {
    return { steps: cleaned, fallbackUsed: false };
  }
  const trimmed = fallback.trim();
  if (trimmed.length === 0) {
    return { steps: ["Investigate opportunity and outline next actions."], fallbackUsed: true };
  }
  return { steps: [trimmed], fallbackUsed: true };
};

type CycleDetectionRecord = {
  planId: string;
  repeatedSegments: string[];
  repeatedSteps: string[];
  generatedAt: string;
};

type PlanFingerprintRecord = {
  planId: string;
  fingerprint: string;
  generatedAt: string;
};

type AnomalyRecord = {
  planId: string;
  message: string;
  generatedAt: string;
};

interface MultiAgentSafetyState {
  maxStepCap: number;
  cycles: CycleDetectionRecord[];
  runawayGenerations: number;
  fallbackActivations: number;
  anomalyFlags: Set<string>;
  anomalyLog: AnomalyRecord[];
  recentFingerprints: PlanFingerprintRecord[];
  triggerReason: string | null;
  guardrailSummary: string;
  lastEvaluationAt: string | null;
  fallbackActive: boolean;
  fallbackLastTriggeredAt: string | null;
}

const MAX_HISTORY = 10;
const MAX_FINGERPRINTS = 10;
const MAX_ANOMALIES = 12;
const MAX_CYCLE_RECORDS = 8;

const safetyState: MultiAgentSafetyState = {
  maxStepCap: 18,
  cycles: [],
  runawayGenerations: 0,
  fallbackActivations: 0,
  anomalyFlags: new Set(),
  anomalyLog: [],
  recentFingerprints: [],
  triggerReason: null,
  guardrailSummary: "Segment chunking at 3 steps, hard cap at 18 steps, progressive similarity checks",
  lastEvaluationAt: null,
  fallbackActive: false,
  fallbackLastTriggeredAt: null,
};

const chunk = <T>(items: T[], size: number): T[][] => {
  if (size <= 0) {
    return [items.slice()];
  }
  const groups: T[][] = [];
  for (let index = 0; index < items.length; index += size) {
    groups.push(items.slice(index, index + size));
  }
  return groups;
};

const coerceDifficultyLabel = (difficulty: Difficulty): string => {
  switch (difficulty) {
    case "low":
      return "Quick-win lane";
    case "high":
      return "Advanced orchestration";
    default:
      return "Focused sprint";
  }
};

const normaliseContext = async (input: MultiAgentWorkflowInput): Promise<OpportunityContext> => {
  if (input.opportunityId) {
    const detail = await getOpportunityDetailFromDb(input.opportunityId);
    if (!detail) {
      throw new Error("Opportunity detail not found for multi-agent workflow");
    }
    const ensured = ensureSteps(
      detail.steps.map((step) => step.content),
      detail.playbook.summary || detail.opportunity.description || detail.opportunity.title
    );
    return {
      opportunityId: detail.opportunity.id,
      source: "existing",
      title: detail.opportunity.title,
      summary: detail.playbook.summary || detail.opportunity.description,
      difficulty: detail.opportunity.difficulty,
      steps: ensured.steps,
      fallbackTriggered: ensured.fallbackUsed,
    };
  }

  if (input.communityOpportunityId) {
    const community = await getCommunityOpportunityById(input.communityOpportunityId);
    if (!community) {
      throw new Error("Community opportunity not found for multi-agent workflow");
    }
    const ensured = ensureSteps(community.steps, community.description || community.title);
    return {
      opportunityId: community.id,
      source: "community",
      title: community.title,
      summary: community.description || community.title,
      difficulty: community.difficulty !== null && community.difficulty <= 2 ? "low" : community.difficulty !== null && community.difficulty >= 4 ? "high" : "medium",
      steps: ensured.steps,
      fallbackTriggered: ensured.fallbackUsed,
    };
  }

  throw new Error("Either opportunityId or communityOpportunityId must be provided");
};

const synthesiseSegments = (context: OpportunityContext): MultiAgentSegmentPlan[] => {
  const clusters = chunk(context.steps, 3);
  const segments = clusters.map((cluster, index) => {
    const label = cluster[0] ?? `Segment ${index + 1}`;
    const sharedInsights = cluster.map((step, stepIndex) => `Insight ${index + 1}.${stepIndex + 1}: ${step}`);
    return {
      id: `segment-${index + 1}`,
      label,
      focusSteps: cluster,
      sharedInsights,
      handoff: "",
    } satisfies MultiAgentSegmentPlan;
  });

  segments.forEach((segment, index) => {
    const downstream = segments[index + 1];
    if (downstream) {
      segment.handoff = `Relay synthesized insights to ${downstream.id} (${downstream.label}) for follow-up.`;
    } else {
      segment.handoff = "Finalize shared artifacts and deliver to coordinator.";
    }
  });

  return segments;
};

const buildDeliverable = (context: OpportunityContext, segments: MultiAgentSegmentPlan[]) => {
  const timeline = segments.map((segment, index) => ({
    phase: segment.label,
    durationHours: Math.max(6, Math.round((segment.focusSteps.length + index + 1) * 3.5)),
  }));

  const artifacts = segments.map((segment) => ({
    title: `Artifact · ${segment.label}`,
    description: segment.sharedInsights.join("; "),
  }));

  return {
    executiveSummary: `Multi-agent coalition orchestrated a ${coerceDifficultyLabel(context.difficulty)} across ${segments.length} segments for "${context.title}".`,
    recommendedTimeline: timeline,
    sharedArtifacts: artifacts,
  };
};

export const runMultiAgentWorkflow = async (input: MultiAgentWorkflowInput): Promise<MultiAgentWorkflowPlan> => {
  if (!input.userId) {
    throw new Error("userId is required for multi-agent workflow");
  }

  const context = await normaliseContext(input);
  const segments = synthesiseSegments(context);
  const generatedAt = new Date().toISOString();

  const collaborationNotes = segments.map((segment, index) => {
    const downstream = segments[index + 1];
    if (!downstream) {
      return `Segment ${index + 1} finalizes artifacts for coordinator review.`;
    }
    return `Segment ${index + 1} hands off structured notes to ${downstream.id} focusing on ${downstream.label}.`;
  });

  const plan: MultiAgentWorkflowPlan = {
    planId: randomUUID(),
    generatedAt,
    userId: input.userId,
    opportunityId: context.opportunityId,
    source: context.source,
    summary: context.summary,
    segments,
    collaborationNotes,
    combinedDeliverable: buildDeliverable(context, segments),
  };

  multiAgentHistory.push(plan);
  while (multiAgentHistory.length > MAX_HISTORY) {
    multiAgentHistory.shift();
  }

  const fingerprintSource = segments.map((segment) => `${segment.label}::${segment.focusSteps.join("|")}`).join("||");
  const fingerprint = createHash("sha256").update(fingerprintSource).digest("hex").slice(0, 16);

  const stepCount = segments.reduce((total, segment) => total + segment.focusSteps.length, 0);
  const repeatedSteps = new Map<string, string>();
  const cycleSegments = new Set<string>();
  const duplicatedSteps: string[] = [];

  segments.forEach((segment) => {
    segment.focusSteps.forEach((step) => {
      const normalisedStep = step.toLowerCase();
      if (repeatedSteps.has(normalisedStep)) {
        cycleSegments.add(segment.id);
        cycleSegments.add(repeatedSteps.get(normalisedStep) ?? "");
        duplicatedSteps.push(step);
      } else {
        repeatedSteps.set(normalisedStep, segment.id);
      }
    });
  });

  const anomalies: string[] = [];
  if (cycleSegments.size > 0) {
    anomalies.push("Cycle detection flagged repeated steps across segments");
    safetyState.cycles.push({
      planId: plan.planId,
      repeatedSegments: Array.from(cycleSegments).filter(Boolean),
      repeatedSteps: duplicatedSteps,
      generatedAt,
    });
    while (safetyState.cycles.length > MAX_CYCLE_RECORDS) {
      safetyState.cycles.shift();
    }
  }

  if (context.fallbackTriggered) {
    anomalies.push("Fallback mode injected synthetic steps");
    safetyState.fallbackActivations += 1;
    safetyState.fallbackActive = true;
    safetyState.fallbackLastTriggeredAt = generatedAt;
  } else {
    safetyState.fallbackActive = false;
  }

  if (stepCount > safetyState.maxStepCap) {
    anomalies.push(`Runaway generation detected: ${stepCount} steps exceeded cap ${safetyState.maxStepCap}`);
    safetyState.runawayGenerations += 1;
  }

  const uniqueLabels = new Set(segments.map((segment) => segment.label.toLowerCase()));
  if (uniqueLabels.size <= Math.ceil(segments.length / 2) && segments.length > 2) {
    anomalies.push("High similarity across segments detected");
  }

  if (segments.length > 6) {
    anomalies.push("Expansion threshold exceeded (>6 segments)");
  }

  if (anomalies.length === 0) {
    safetyState.triggerReason = null;
  } else {
    safetyState.triggerReason = anomalies[0];
  }

  anomalies.forEach((message) => {
    safetyState.anomalyFlags.add(message);
    safetyState.anomalyLog.push({ planId: plan.planId, message, generatedAt });
  });
  while (safetyState.anomalyLog.length > MAX_ANOMALIES) {
    safetyState.anomalyLog.shift();
  }

  safetyState.recentFingerprints.push({ planId: plan.planId, fingerprint, generatedAt });
  while (safetyState.recentFingerprints.length > MAX_FINGERPRINTS) {
    safetyState.recentFingerprints.shift();
  }

  safetyState.lastEvaluationAt = generatedAt;

  return plan;
};

export const getMultiAgentSafetySnapshot = () => {
  const lastPlan = multiAgentHistory[multiAgentHistory.length - 1] ?? null;
  const anomalyFlags = Array.from(safetyState.anomalyFlags);
  const needsAttention =
    anomalyFlags.length > 0 || safetyState.runawayGenerations > 0 || safetyState.cycles.length > 0;

  return {
    status: needsAttention ? "needs_attention" : "safe",
    plansGenerated: multiAgentHistory.length,
    lastPlanAt: lastPlan?.generatedAt ?? null,
    triggerReason: safetyState.triggerReason,
    guardrailSummary: safetyState.guardrailSummary,
    fallbackActive: safetyState.fallbackActive,
    fallbackActivations: safetyState.fallbackActivations,
    fallbackLastTriggeredAt: safetyState.fallbackLastTriggeredAt,
    cyclesDetected: safetyState.cycles.map((record) => ({
      planId: record.planId,
      repeatedSegments: record.repeatedSegments,
      repeatedSteps: record.repeatedSteps,
      generatedAt: record.generatedAt,
    })),
    runawayGenerationCounter: safetyState.runawayGenerations,
    recentPlanFingerprints: safetyState.recentFingerprints,
    maxStepCap: safetyState.maxStepCap,
    anomalyFlags,
    anomalyLog: safetyState.anomalyLog,
    lastEvaluationAt: safetyState.lastEvaluationAt,
  };
};

export const getMultiAgentWorkflowPlanById = (planId: string): MultiAgentWorkflowPlan | null =>
  multiAgentHistory.find((entry) => entry.planId === planId) ?? null;
