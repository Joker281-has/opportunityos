export interface ProfilePayload {
  email: string;
  name: string;
  skills: string[];
  interests: string[];
  userId?: string;
}

export interface Profile {
  id: string;
  email: string;
  name: string;
  skills: string[];
  interests: string[];
  createdAt?: string;
  updatedAt?: string;
}

export type Difficulty = "low" | "medium" | "high";

export interface Opportunity {
  id: string;
  userId: string;
  title: string;
  description: string;
  category: string;
  difficulty: Difficulty;
  estimatedTimeHours: number;
  estimatedCost: number | null;
  createdAt?: string;
  vectorEmbedding?: number[] | null;
  score: number;
  returnOnEffort: number;
  fitReport: FitReport;
}

export interface FitReport {
  skillsMatched: string[];
  missingSkills: string[];
  interestAlignmentScore: number;
}

export interface Playbook {
  id: string;
  opportunityId: string;
  title: string;
  summary: string;
}

export interface PlaybookStep {
  id: string;
  playbookId: string;
  stepNumber: number;
  content: string;
}

export interface OpportunityDetail {
  opportunity: Opportunity;
  playbook: Playbook;
  steps: PlaybookStep[];
  score: number;
  returnOnEffort: number;
  fitReport: FitReport;
}

export interface FeedbackLog {
  id: string;
  opportunityId: string;
  rating: number;
  feedback: string;
  createdAt?: string;
}

export type GraphNodeType = "user" | "opportunity" | "skill" | "community_opportunity" | "creator";

export interface GraphNode {
  id: string;
  type: GraphNodeType;
  label: string;
  score?: number;
  returnOnEffort?: number;
}

export interface GraphEdge {
  id: string;
  from: string;
  to: string;
  weight: number;
  label?: string;
}

export interface OpportunityGraph {
  nodes: GraphNode[];
  edges: GraphEdge[];
}

export interface UserProfileExt {
  userId: string;
  avatarUrl?: string | null;
  bio?: string | null;
  headline?: string | null;
}

export interface CommunityOpportunityInput {
  title: string;
  description: string;
  steps: string[];
  skills?: string[];
  roi?: number | null;
  difficulty?: number | null;
}

export interface CommunityOpportunitySummary {
  id: string;
  userId: string;
  title: string;
  description: string;
  steps: string[];
  skills: string[];
  roi: number | null;
  difficulty: number | null;
  averageRating?: number | null;
  reviewCount?: number;
  createdAt?: string;
}

export interface CommunityOpportunityListing {
  opportunity: CommunityOpportunitySummary;
  creator: Profile | null;
  creatorProfile: UserProfileExt | null;
  followerCount: number;
  isFollowing: boolean;
}

export interface OpportunityReview {
  id: string;
  userId: string;
  opportunityId: string;
  rating: number;
  comment: string | null;
  createdAt?: string;
}

export interface CommunityOpportunityDetail {
  opportunity: CommunityOpportunitySummary;
  creator: Profile | null;
  creatorProfile: UserProfileExt | null;
  followerCount: number;
  isFollowing: boolean;
  reviews: OpportunityReview[];
  viewerReview: OpportunityReview | null;
}

export interface DiscoveryPulse {
  creatorRank: Array<{ userId: string; score: number; followers: number }>;
  hotOpportunities: Array<{ opportunityId: string; score: number }>;
  networkInfluence: Array<{ userId: string; influence: number }>;
  socialSimilarity: Array<{ sourceUserId: string; targetUserId: string; similarity: number }>;
  trendingTags: string[];
}

export interface SocialFeedSnapshot {
  followingCreators: Array<{
    userId: string;
    profile: Profile | null;
    ext: UserProfileExt | null;
    followerCount: number;
  }>;
  recommendedCreators: CommunityOpportunityListing[];
  topContributors: Array<{
    userId: string;
    followerCount: number;
    opportunityCount: number;
    latestOpportunity: CommunityOpportunitySummary | null;
  }>;
  activity: Array<{
    id: string;
    type: "review" | "opportunity";
    message: string;
    timestamp: string;
    opportunityId?: string;
    rating?: number;
  }>;
  newCommunity: CommunityOpportunityListing[];
  highRatedReviews: OpportunityReview[];
  fromFollowing: CommunityOpportunityListing[];
}

export type ProductInterval = "monthly" | "yearly" | "one-time";

export interface Product {
  id: string;
  name: string;
  description: string;
  priceCents: number;
  interval: ProductInterval;
}

export type SubscriptionStatus = "active" | "canceled" | "past_due";

export interface SubscriptionSummary {
  status: SubscriptionStatus;
  subscription: {
    id: string;
    productId: string;
    status: SubscriptionStatus;
    renewsAt: string | null;
    product?: Product;
  } | null;
}

export interface AffiliateLink {
  id: string;
  url: string;
  commissionRate: number;
  source: string;
}

export interface MarketOpportunity {
  id: string;
  userId: string;
  title: string;
  description: string;
  category: string;
  difficulty: Difficulty;
  estimatedTimeHours: number;
  estimatedCost: number | null;
  createdAt?: string;
}

export interface MarketInsightMetaSummary {
  opportunityId: string;
  source: string;
  tags: string[];
  popularity: number;
  roiScore?: number;
  createdAt?: string;
}

export interface MarketPulseSummary {
  recent: Array<{ opportunity: MarketOpportunity; meta: MarketInsightMetaSummary | null }>;
  last24hCount: number;
  tagCounts: Record<string, number>;
  sourceCounts: Record<string, number>;
}

type ApiErrorPayload = {
  error?: string;
};

const readEnv = (): Record<string, string | undefined> =>
  (globalThis as unknown as {
    process?: {
      env?: Record<string, string | undefined>;
    };
  })?.process?.env ?? {};

const getApiBase = (): string => {
  const base = readEnv().NEXT_PUBLIC_BACKEND_URL;
  if (!base) {
    throw new Error("NEXT_PUBLIC_BACKEND_URL is not configured");
  }
  return base.replace(/\/$/, "");
};

const buildHeaders = (headers?: HeadersInit): HeadersInit => ({
  Accept: "application/json",
  ...headers,
});

const request = async <T>(path: string, init?: RequestInit): Promise<T> => {
  const base = getApiBase();
  const url = `${base}${path.startsWith("/") ? path : `/${path}`}`;

  try {
    const response = await fetch(url, {
      ...init,
      headers: buildHeaders(init?.headers),
    });

    if (!response.ok) {
      let message = response.statusText;
      try {
        const payload = (await response.json()) as ApiErrorPayload;
        if (payload.error) {
          message = payload.error;
        }
      } catch (parseError) {
        console.warn("Failed to parse error payload", parseError);
      }

      throw new Error(message || "Request failed");
    }

    return (await response.json()) as T;
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Network request failed";
    throw new Error(message);
  }
};

export const initProfile = async (payload: ProfilePayload): Promise<Profile> => {
  return request<Profile>("/profile/init", {
    method: "POST",
    body: JSON.stringify(payload),
    headers: {
      "Content-Type": "application/json",
    },
  });
};

export const fetchOpportunityFeed = async (
  userId: string
): Promise<Opportunity[]> => {
  const query = new URLSearchParams({ userId }).toString();
  const data = await request<{ opportunities: Opportunity[] }>(
    `/opportunities/feed?${query}`
  );
  return data.opportunities;
};

export const fetchOpportunityDetail = async (
  id: string
): Promise<OpportunityDetail> => {
  return request<OpportunityDetail>(`/opportunities/${encodeURIComponent(id)}`);
};

export const submitOpportunityFeedback = async (
  id: string,
  payload: { rating: number; feedback: string }
): Promise<FeedbackLog> => {
  return request<FeedbackLog>(`/opportunities/${encodeURIComponent(id)}/feedback`, {
    method: "POST",
    body: JSON.stringify(payload),
    headers: {
      "Content-Type": "application/json",
    },
  });
};

export const fetchOpportunityGraph = async (
  userId: string
): Promise<OpportunityGraph> => {
  return request<OpportunityGraph>(`/graph/user/${encodeURIComponent(userId)}`);
};

export const fetchProducts = async (): Promise<Product[]> => {
  const data = await request<{ products: Product[] }>("/billing/products");
  return data.products;
};

export const fetchSubscriptionStatus = async (
  userId: string
): Promise<SubscriptionSummary> => {
  const query = new URLSearchParams({ userId }).toString();
  return request<SubscriptionSummary>(`/billing/status?${query}`);
};

export const startCheckout = async (
  userId: string,
  productId: string
): Promise<{ url: string }> => {
  const data = await request<{ url: string }>("/billing/checkout", {
    method: "POST",
    body: JSON.stringify({ userId, productId }),
    headers: {
      "Content-Type": "application/json",
    },
  });
  return { url: data.url };
};

export const cancelSubscription = async (userId: string): Promise<void> => {
  await request<{ subscription: unknown }>("/billing/cancel", {
    method: "POST",
    body: JSON.stringify({ userId }),
    headers: {
      "Content-Type": "application/json",
    },
  });
};

export const fetchAffiliateLinks = async (
  opportunityId: string
): Promise<AffiliateLink[]> => {
  const data = await request<{ links: AffiliateLink[] }>(
    `/opportunities/${encodeURIComponent(opportunityId)}/affiliate`
  );
  return data.links;
};

export const fetchMarketPulse = async (): Promise<MarketPulseSummary> => {
  return request<MarketPulseSummary>("/market/recent");
};

export const createCommunityOpportunity = async (
  payload: CommunityOpportunityInput & { userId: string }
): Promise<CommunityOpportunitySummary> => {
  const { userId, ...rest } = payload;
  const response = await request<{ opportunity: CommunityOpportunitySummary }>("/community/opportunities", {
    method: "POST",
    body: JSON.stringify({ userId, ...rest }),
    headers: { "Content-Type": "application/json" },
  });
  return response.opportunity;
};

export const fetchCommunityOpportunities = async (
  options?: { filter?: "trending" | "new" | "top-rated"; viewerId?: string }
): Promise<CommunityOpportunityListing[]> => {
  const params = new URLSearchParams();
  if (options?.filter) {
    params.set("filter", options.filter);
  }
  if (options?.viewerId) {
    params.set("viewerId", options.viewerId);
  }
  const path = params.toString().length > 0 ? `/community/opportunities?${params.toString()}` : "/community/opportunities";
  const data = await request<{ opportunities: CommunityOpportunityListing[] }>(path);
  return data.opportunities;
};

export const fetchCommunityOpportunityDetail = async (
  id: string,
  viewerId?: string
): Promise<CommunityOpportunityDetail> => {
  const params = new URLSearchParams();
  if (viewerId) {
    params.set("viewerId", viewerId);
  }
  const suffix = params.toString().length > 0 ? `?${params.toString()}` : "";
  return request<CommunityOpportunityDetail>(`/community/opportunities/${encodeURIComponent(id)}${suffix}`);
};

export const reviewCommunityOpportunity = async (
  id: string,
  payload: { userId: string; rating: number; comment?: string }
): Promise<{ review: OpportunityReview; opportunity: CommunityOpportunitySummary | null }> => {
  return request<{ review: OpportunityReview; opportunity: CommunityOpportunitySummary | null }>(
    `/community/opportunities/${encodeURIComponent(id)}/review`,
    {
      method: "POST",
      body: JSON.stringify(payload),
      headers: { "Content-Type": "application/json" },
    }
  );
};

export const toggleFollowCreator = async (
  targetUserId: string,
  followerId: string
): Promise<{ isFollowing: boolean; followerCount: number }> => {
  return request<{ isFollowing: boolean; followerCount: number }>(
    `/community/follow/${encodeURIComponent(targetUserId)}`,
    {
      method: "POST",
      body: JSON.stringify({ followerId }),
      headers: { "Content-Type": "application/json" },
    }
  );
};

export const fetchDiscoveryPulse = async (): Promise<DiscoveryPulse> => {
  return request<DiscoveryPulse>("/discovery/pulse");
};

export const fetchSocialFeedSnapshot = async (viewerId: string): Promise<SocialFeedSnapshot> => {
  const params = new URLSearchParams({ viewerId });
  return request<SocialFeedSnapshot>(`/community/social?${params.toString()}`);
};

export type AgentJobStatus = "queued" | "running" | "success" | "failed" | "canceled";

export interface AgentJobSummary {
  id: string;
  userId: string;
  opportunityId: string;
  status: AgentJobStatus;
  progress: number;
  log: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface AgentOutputSummary {
  id: string;
  jobId: string;
  step: string;
  output: Record<string, unknown>;
  createdAt?: string;
}

export interface AgentJobDetail {
  job: AgentJobSummary;
  outputs: AgentOutputSummary[];
}

export const runOpportunityAgent = async (payload: {
  userId: string;
  opportunityId?: string;
  communityOpportunityId?: string;
}): Promise<AgentJobDetail> => {
  return request<AgentJobDetail>("/agents/jobs", {
    method: "POST",
    body: JSON.stringify(payload),
    headers: { "Content-Type": "application/json" },
  });
};

export const fetchAgentJobs = async (userId: string): Promise<AgentJobSummary[]> => {
  const params = new URLSearchParams({ userId });
  const data = await request<{ jobs: AgentJobSummary[] }>(`/agents/jobs?${params.toString()}`);
  return data.jobs;
};

export const fetchAgentJob = async (jobId: string): Promise<AgentJobDetail> => {
  return request<AgentJobDetail>(`/agents/jobs/${encodeURIComponent(jobId)}`);
};

export const cancelAgentJob = async (jobId: string): Promise<AgentJobSummary> => {
  const data = await request<{ job: AgentJobSummary }>(`/agents/jobs/${encodeURIComponent(jobId)}/cancel`, {
    method: "POST",
  });
  return data.job;
};

export interface MultiAgentSegmentPlan {
  id: string;
  label: string;
  focusSteps: string[];
  sharedInsights: string[];
  handoff: string;
}

export interface MultiAgentDeliverable {
  executiveSummary: string;
  recommendedTimeline: Array<{ phase: string; durationHours: number }>;
  sharedArtifacts: Array<{ title: string; description: string }>;
}

export interface MultiAgentResult {
  planId: string;
  generatedAt: string;
  userId: string;
  opportunityId: string;
  source: "existing" | "community";
  summary: string;
  segments: MultiAgentSegmentPlan[];
  collaborationNotes: string[];
  combinedDeliverable: MultiAgentDeliverable;
}

export interface MultiAgentSafetySnapshot {
  status: "safe" | "needs_attention";
  plansGenerated: number;
  lastPlanAt: string | null;
  triggerReason: string | null;
  guardrailSummary: string;
  fallbackActive: boolean;
  fallbackActivations: number;
  fallbackLastTriggeredAt: string | null;
  cyclesDetected: Array<{
    planId: string;
    repeatedSegments: string[];
    repeatedSteps: string[];
    generatedAt: string;
  }>;
  runawayGenerationCounter: number;
  recentPlanFingerprints: Array<{ planId: string; fingerprint: string; generatedAt: string }>;
  maxStepCap: number;
  anomalyFlags: string[];
  anomalyLog: Array<{ planId: string; message: string; generatedAt: string }>;
  lastEvaluationAt: string | null;
}

interface RunMultiAgentOptions {
  userId?: string;
  community?: boolean;
}

export async function runMultiAgentWorkflow(opportunityId: string): Promise<MultiAgentResult>;
export async function runMultiAgentWorkflow(
  opportunityId: string,
  options: RunMultiAgentOptions
): Promise<MultiAgentResult>;
export async function runMultiAgentWorkflow(
  opportunityId: string,
  options: RunMultiAgentOptions = {}
): Promise<MultiAgentResult> {
  const { userId, community } = options;
  if (!userId) {
    throw new Error("userId is required to generate a multi-agent workflow");
  }

  const payload: Record<string, string> = { userId };
  if (community) {
    payload.communityOpportunityId = opportunityId;
  } else {
    payload.opportunityId = opportunityId;
  }

  return request<MultiAgentResult>("/multi-agent/workflows", {
    method: "POST",
    body: JSON.stringify(payload),
    headers: { "Content-Type": "application/json" },
  });
}

export const fetchMultiAgentWorkflow = async (planId: string): Promise<MultiAgentResult> => {
  return request<MultiAgentResult>(`/multi-agent/workflows/${encodeURIComponent(planId)}`);
};

export const fetchMultiAgentSafety = async (): Promise<MultiAgentSafetySnapshot> => {
  return request<MultiAgentSafetySnapshot>("/multi-agent/safety");
};
