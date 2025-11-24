import { createClient, SupabaseClient } from "@supabase/supabase-js";
import {
  FeedbackInsert,
  FeedbackLog,
  Opportunity,
  OpportunityDetailCore,
  OpportunityInsert,
  Playbook,
  PlaybookInsert,
  PlaybookStep,
  PlaybookStepInsert,
  Profile,
  ProfileInput,
  Skill,
  UserSkill,
  OpportunitySkill,
  MarketInsightMeta,
  Product,
  Subscription,
  AffiliateLink,
  RevenueEvent,
  SubscriptionStatus,
  AgentJob,
  AgentOutput,
  AgentJobStatus,
  CommunityOpportunity,
  CommunityOpportunityInput,
  OpportunityReview,
  FollowRelationship,
  UserProfileExt,
} from "../types";
import { generateUuid } from "./id";

const rawSupabaseUrl = process.env.SUPABASE_URL;
const rawSupabaseServiceKey = process.env.SUPABASE_SERVICE_KEY;

const isStubUrl = (value?: string | null): boolean => {
  if (!value) {
    return true;
  }

  const normalized = value.trim().toLowerCase();
  if (normalized.length === 0) {
    return true;
  }

  return normalized.includes("localhost") || normalized.includes("127.0.0.1");
};

const isStubKey = (value?: string | null): boolean => {
  if (!value) {
    return true;
  }

  const normalized = value.trim().toLowerCase();
  if (normalized.length === 0) {
    return true;
  }

  const stubTokens = ["dummy", "stub", "test", "local", "example"];
  return stubTokens.some((token) => normalized.includes(token));
};

const hasRealSupabaseCredentials =
  !!rawSupabaseUrl &&
  !!rawSupabaseServiceKey &&
  !isStubUrl(rawSupabaseUrl) &&
  !isStubKey(rawSupabaseServiceKey);

const forceFallback = process.env.SUPABASE_FORCE_FALLBACK === "true";
const forceRemote = process.env.SUPABASE_FORCE_REMOTE === "true";

const usingMemoryStore = forceFallback || (!forceRemote && !hasRealSupabaseCredentials);

type MemoryStore = {
  profiles: Map<string, Profile>;
  opportunities: Map<string, Opportunity>;
  playbooks: Map<string, Playbook>;
  steps: Map<string, PlaybookStep[]>;
  feedback: Map<string, FeedbackLog[]>;
  skills: Map<string, Skill>;
  userSkills: Map<string, UserSkill[]>;
  opportunitySkills: Map<string, OpportunitySkill[]>;
  marketIntelMeta: Map<string, MarketInsightMeta>;
  marketIntelLog: Array<{ id: string; source: string; created: number; duplicates: number; loggedAt: string }>;
  products: Map<string, Product>;
  subscriptions: Map<string, Subscription>;
  affiliateLinks: Map<string, AffiliateLink[]>;
  revenueEvents: RevenueEvent[];
  agentJobs: Map<string, AgentJob>;
  agentOutputs: Map<string, AgentOutput[]>;
  userProfilesExt: Map<string, UserProfileExt>;
  communityOpportunities: Map<string, CommunityOpportunity>;
  opportunityReviews: Map<string, OpportunityReview>;
  reviewsByOpportunity: Map<string, Set<string>>;
  reviewsByComposite: Map<string, string>;
  followers: Map<string, Set<string>>;
  followersReverse: Map<string, Set<string>>;
};

interface ReviewStats {
  averageRating: number | null;
  reviewCount: number;
}

const memoryStore: MemoryStore = {
  profiles: new Map(),
  opportunities: new Map(),
  playbooks: new Map(),
  steps: new Map(),
  feedback: new Map(),
  skills: new Map(),
  userSkills: new Map(),
  opportunitySkills: new Map(),
  marketIntelMeta: new Map(),
  marketIntelLog: [],
  products: new Map(),
  subscriptions: new Map(),
  affiliateLinks: new Map(),
  revenueEvents: [],
  agentJobs: new Map(),
  agentOutputs: new Map(),
  userProfilesExt: new Map(),
  communityOpportunities: new Map(),
  opportunityReviews: new Map(),
  reviewsByOpportunity: new Map(),
  reviewsByComposite: new Map(),
  followers: new Map(),
  followersReverse: new Map(),
};

const computeMemoryReviewStats = (opportunityId: string): ReviewStats => {
  const reviewIds = memoryStore.reviewsByOpportunity.get(opportunityId);
  if (!reviewIds || reviewIds.size === 0) {
    return { averageRating: null, reviewCount: 0 } satisfies ReviewStats;
  }

  const reviews: OpportunityReview[] = [];
  reviewIds.forEach((reviewId) => {
    const review = memoryStore.opportunityReviews.get(reviewId);
    if (review) {
      reviews.push(review);
    }
  });

  if (reviews.length === 0) {
    return { averageRating: null, reviewCount: 0 } satisfies ReviewStats;
  }

  const total = reviews.reduce((sum, review) => sum + review.rating, 0);
  return {
    averageRating: Number.parseFloat((total / reviews.length).toFixed(2)) || null,
    reviewCount: reviews.length,
  } satisfies ReviewStats;
};

const getReviewStatsForOpportunityIds = async (opportunityIds: string[]): Promise<Map<string, ReviewStats>> => {
  const unique = Array.from(new Set(opportunityIds.filter((id) => id)));
  const stats = new Map<string, ReviewStats>();

  if (unique.length === 0) {
    return stats;
  }

  if (usingMemoryStore) {
    warnMemoryStore();
    unique.forEach((id) => {
      stats.set(id, computeMemoryReviewStats(id));
    });
    return stats;
  }

  const client = getClient();
  const { data, error } = await client
    .from("opportunity_reviews")
    .select("opportunity_id, rating")
    .in("opportunity_id", unique);

  if (error) {
    logAndThrow("getReviewStatsForOpportunityIds", error);
  }

  (data ?? []).forEach((row: any) => {
    const opportunityId = row.opportunity_id;
    const rating = Number.parseInt(String(row.rating ?? 0), 10);
    if (!opportunityId || Number.isNaN(rating)) {
      return;
    }

    const existing = stats.get(opportunityId) ?? { averageRating: null, reviewCount: 0 } satisfies ReviewStats;
    const total = (existing.averageRating ?? 0) * existing.reviewCount + rating;
    const newCount = existing.reviewCount + 1;
    stats.set(opportunityId, {
      averageRating: Number.parseFloat((total / newCount).toFixed(2)) || null,
      reviewCount: newCount,
    });
  });

  unique.forEach((id) => {
    if (!stats.has(id)) {
      stats.set(id, { averageRating: null, reviewCount: 0 });
    }
  });

  return stats;
};

const DEFAULT_PRODUCTS: Product[] = [
  {
    id: "eeee1111-2222-3333-4444-555566667777",
    name: "Pro Monthly",
    description: "Unlock all premium automations, advanced analytics, and revenue tooling on a monthly cadence.",
    priceCents: 1200,
    interval: "monthly",
  },
  {
    id: "ffff1111-2222-3333-4444-555566667777",
    name: "Pro Yearly",
    description: "Yearly plan with two months free, including all Pro features and priority support.",
    priceCents: 10000,
    interval: "yearly",
  },
];

let memoryWarningLogged = false;

const warnMemoryStore = () => {
  if (usingMemoryStore && !memoryWarningLogged) {
    console.warn(
      "Supabase credentials missing; using in-memory data store for OpportunityOS backend"
    );
    memoryWarningLogged = true;
  }
};

const seedMemoryProducts = () => {
  if (!usingMemoryStore) {
    return;
  }

  if (memoryStore.products.size === 0) {
    const timestamp = new Date().toISOString();
    DEFAULT_PRODUCTS.forEach((product) => {
      memoryStore.products.set(product.id, {
        ...product,
        createdAt: timestamp,
      });
    });
  }
};

let cachedClient: SupabaseClient | null = null;

const logAndThrow = (context: string, error: unknown): never => {
  console.error(`[Supabase] ${context}`, error);
  if (error instanceof Error) {
    throw error;
  }

  throw new Error(typeof error === "string" ? error : JSON.stringify(error));
};

const getClient = (): SupabaseClient => {
  if (usingMemoryStore) {
    throw new Error("Supabase credentials are not configured");
  }

  if (cachedClient) {
    return cachedClient;
  }

  const url = process.env.SUPABASE_URL as string;
  const serviceKey = process.env.SUPABASE_SERVICE_KEY as string;

  cachedClient = createClient(url, serviceKey, {
    auth: { persistSession: false },
  });

  return cachedClient;
};

const ensureArray = (value: unknown): string[] => {
  if (!value) {
    return [];
  }

  if (Array.isArray(value)) {
    return value as string[];
  }

  return [String(value)];
};

const normaliseSkillName = (value: string): string => value.trim().toLowerCase();

const coerceVectorEmbedding = (value: unknown): number[] | null => {
  if (value === null || value === undefined) {
    return null;
  }

  if (Array.isArray(value)) {
    const vector = value
      .map((entry) => (typeof entry === "number" ? entry : Number.parseFloat(String(entry))))
      .filter((entry) => Number.isFinite(entry));
    return vector.length > 0 ? vector : null;
  }

  if (typeof value === "string") {
    const trimmed = value.trim();
    if (trimmed.length === 0) {
      return null;
    }

    const cleaned = trimmed.replace(/[(){}\[\]]/g, "");
    const parts = cleaned
      .split(",")
      .map((part) => Number.parseFloat(part.trim()))
      .filter((entry) => Number.isFinite(entry));

    return parts.length > 0 ? parts : null;
  }

  if (typeof value === "object" && value) {
    const record = value as { data?: unknown };
    if (Array.isArray(record.data)) {
      const vector = record.data
        .map((entry) => (typeof entry === "number" ? entry : Number.parseFloat(String(entry))))
        .filter((entry) => Number.isFinite(entry));
      return vector.length > 0 ? vector : null;
    }
  }

  return null;
};

const cosineSimilarity = (a: number[] | null | undefined, b: number[] | null | undefined): number => {
  if (!a || !b || a.length === 0 || b.length === 0 || a.length !== b.length) {
    return 0;
  }

  let dot = 0;
  let magA = 0;
  let magB = 0;

  for (let index = 0; index < a.length; index += 1) {
    const av = a[index];
    const bv = b[index];
    dot += av * bv;
    magA += av * av;
    magB += bv * bv;
  }

  if (magA === 0 || magB === 0) {
    return 0;
  }

  return dot / (Math.sqrt(magA) * Math.sqrt(magB));
};

const mapProfile = (row: any): Profile => ({
  id: row.id,
  email: row.email,
  name: row.name,
  skills: ensureArray(row.skills),
  interests: ensureArray(row.interests),
  createdAt: row.created_at ?? undefined,
  updatedAt: row.updated_at ?? undefined,
});

const mapOpportunity = (row: any): Opportunity => ({
  id: row.id,
  userId: row.user_id,
  title: row.title,
  description: row.description,
  category: row.category,
  difficulty: row.difficulty,
  estimatedTimeHours: row.estimated_time_hours,
  estimatedCost: row.estimated_cost,
  vectorEmbedding: coerceVectorEmbedding(row.vector_embedding),
  createdAt: row.created_at ?? undefined,
});

const mapPlaybook = (row: any): Playbook => ({
  id: row.id,
  opportunityId: row.opportunity_id,
  title: row.title,
  summary: row.summary,
  createdAt: row.created_at ?? undefined,
});

const mapPlaybookStep = (row: any): PlaybookStep => ({
  id: row.id,
  playbookId: row.playbook_id,
  stepNumber: row.step_number,
  content: row.content,
  createdAt: row.created_at ?? undefined,
});

const mapFeedback = (row: any): FeedbackLog => ({
  id: row.id,
  opportunityId: row.opportunity_id,
  rating: row.rating,
  feedback: row.feedback,
  createdAt: row.created_at ?? undefined,
});

const mapSkill = (row: any): Skill => ({
  id: row.id,
  name: row.name,
  createdAt: row.created_at ?? undefined,
});

const mapUserSkill = (row: any): UserSkill => ({
  id: row.id,
  userId: row.user_id,
  skillId: row.skill_id,
  proficiency: row.proficiency,
  createdAt: row.created_at ?? undefined,
});

const mapOpportunitySkill = (row: any): OpportunitySkill => ({
  id: row.id,
  opportunityId: row.opportunity_id,
  skillId: row.skill_id,
  importance: row.importance,
  createdAt: row.created_at ?? undefined,
});

const mapMarketInsightMeta = (row: any): MarketInsightMeta => ({
  opportunityId: row.opportunity_id,
  source: row.source,
  tags: ensureArray(row.tags),
  popularity: Number.parseFloat(row.popularity ?? 0) || 0,
  roiScore: row.roi ?? undefined,
  createdAt: row.created_at ?? undefined,
});

const mapProduct = (row: any): Product => ({
  id: row.id,
  name: row.name,
  description: row.description,
  priceCents: Number.parseInt(String(row.price_cents ?? row.priceCents ?? 0), 10),
  interval: (row.interval ?? row["interval"]) as Product["interval"],
  createdAt: row.created_at ?? undefined,
});

const mapSubscription = (row: any): Subscription => ({
  id: row.id,
  userId: row.user_id,
  productId: row.product_id,
  status: row.status as SubscriptionStatus,
  renewsAt: row.renews_at ?? null,
  createdAt: row.created_at ?? undefined,
  product: row.products ? mapProduct(row.products) : undefined,
});

const mapAffiliateLink = (row: any): AffiliateLink => ({
  id: row.id,
  opportunityId: row.opportunity_id,
  url: row.url,
  commissionRate: Number.parseFloat(String(row.commission_rate ?? row.commissionRate ?? 0)) || 0,
  source: row.source,
  createdAt: row.created_at ?? undefined,
});

const mapRevenueEvent = (row: any): RevenueEvent => ({
  id: row.id,
  userId: row.user_id ?? null,
  opportunityId: row.opportunity_id ?? null,
  amountCents: Number.parseInt(String(row.amount_cents ?? row.amountCents ?? 0), 10),
  type: row.type,
  timestamp: row.timestamp ?? row.created_at ?? undefined,
});

const parseStringArrayFromJson = (value: unknown): string[] => {
  if (!value) {
    return [];
  }

  if (Array.isArray(value)) {
    return value
      .map((entry) => (typeof entry === "string" ? entry.trim() : String(entry ?? "").trim()))
      .filter((entry) => entry.length > 0);
  }

  if (typeof value === "string") {
    const trimmed = value.trim();
    if (trimmed.startsWith("[") && trimmed.endsWith("]")) {
      try {
        const parsed = JSON.parse(trimmed);
        if (Array.isArray(parsed)) {
          return parsed
            .map((entry) => (typeof entry === "string" ? entry.trim() : String(entry ?? "").trim()))
            .filter((entry) => entry.length > 0);
        }
      } catch (error) {
        console.warn("Failed to parse JSON array", error);
      }
    }

    if (trimmed.length === 0) {
      return [];
    }

    return trimmed
      .split(/[,\n]+/)
      .map((chunk) => chunk.trim())
      .filter((chunk) => chunk.length > 0);
  }

  return [];
};

const mapUserProfileExt = (row: any): UserProfileExt => ({
  userId: row.user_id,
  avatarUrl: row.avatar_url ?? null,
  bio: row.bio ?? null,
  headline: row.headline ?? null,
  createdAt: row.created_at ?? undefined,
});

const mapCommunityOpportunity = (row: any): CommunityOpportunity => ({
  id: row.id,
  userId: row.user_id,
  title: row.title,
  description: row.description,
  steps: parseStringArrayFromJson(row.steps),
  skills: parseStringArrayFromJson(row.skills),
  roi: row.roi !== undefined && row.roi !== null ? Number.parseFloat(row.roi) : null,
  difficulty: row.difficulty !== undefined && row.difficulty !== null ? Number.parseInt(String(row.difficulty), 10) : null,
  embedding: coerceVectorEmbedding(row.embedding),
  createdAt: row.created_at ?? undefined,
  averageRating: row.average_rating ?? row.averageRating ?? null,
  reviewCount: row.review_count ?? row.reviewCount ?? undefined,
});

const coerceAgentStatus = (value: unknown): AgentJobStatus => {
  const allowed: AgentJobStatus[] = ["queued", "running", "success", "failed", "canceled"];
  if (typeof value === "string") {
    const normalized = value.toLowerCase() as AgentJobStatus;
    if (allowed.includes(normalized)) {
      return normalized;
    }
  }
  return "queued";
};

const clampProgress = (value: unknown): number => {
  const numeric = Number.parseInt(String(value ?? 0), 10);
  if (!Number.isFinite(numeric)) {
    return 0;
  }
  return Math.min(100, Math.max(0, numeric));
};

const mapAgentJob = (row: any): AgentJob => ({
  id: row.id,
  userId: row.user_id,
  opportunityId: row.opportunity_id,
  status: coerceAgentStatus(row.status),
  progress: clampProgress(row.progress),
  log: typeof row.log === "string" ? row.log : "",
  createdAt: row.created_at ?? undefined,
  updatedAt: row.updated_at ?? undefined,
});

const mapAgentOutput = (row: any): AgentOutput => ({
  id: row.id,
  jobId: row.job_id,
  step: row.step,
  output: (row.output ?? {}) as Record<string, unknown>,
  createdAt: row.created_at ?? undefined,
});

const mapOpportunityReview = (row: any): OpportunityReview => ({
  id: row.id,
  userId: row.user_id,
  opportunityId: row.opportunity_id,
  rating: Number.parseInt(String(row.rating ?? 0), 10),
  comment: row.comment ?? null,
  createdAt: row.created_at ?? undefined,
});

const mapFollowRelationship = (row: any): FollowRelationship => ({
  followerId: row.follower_id,
  followingId: row.following_id,
  createdAt: row.created_at ?? undefined,
});

export const upsertProfile = async (input: ProfileInput): Promise<Profile> => {
  const id = input.id ?? generateUuid();

  if (usingMemoryStore) {
    warnMemoryStore();
    const existing = memoryStore.profiles.get(id);
    const timestamp = new Date().toISOString();
    const record: Profile = {
      id,
      email: input.email,
      name: input.name,
      skills: [...input.skills],
      interests: [...input.interests],
      createdAt: existing?.createdAt ?? timestamp,
      updatedAt: timestamp,
    };

    memoryStore.profiles.set(id, record);
    return record;
  }

  const client = getClient();

  const payload = {
    id,
    email: input.email,
    name: input.name,
    skills: input.skills,
    interests: input.interests,
  };

  const { data, error } = await client
    .from("profiles")
    .upsert(payload, { onConflict: "id" })
    .select()
    .single();

  if (error) {
    logAndThrow("upsertProfile", error);
  }

  return mapProfile(data);
};

export const upsertUserProfileExt = async (input: {
  userId: string;
  avatarUrl?: string | null;
  bio?: string | null;
  headline?: string | null;
}): Promise<UserProfileExt> => {
  if (usingMemoryStore) {
    warnMemoryStore();
    const timestamp = new Date().toISOString();
    const record: UserProfileExt = {
      userId: input.userId,
      avatarUrl: input.avatarUrl ?? null,
      bio: input.bio ?? null,
      headline: input.headline ?? null,
      createdAt: memoryStore.userProfilesExt.get(input.userId)?.createdAt ?? timestamp,
    };
    memoryStore.userProfilesExt.set(input.userId, record);
    return record;
  }

  const client = getClient();
  const { data, error } = await client
    .from("user_profiles_ext")
    .upsert(
      {
        user_id: input.userId,
        avatar_url: input.avatarUrl ?? null,
        bio: input.bio ?? null,
        headline: input.headline ?? null,
      },
      { onConflict: "user_id" }
    )
    .select("*")
    .single();

  if (error) {
    logAndThrow("upsertUserProfileExt", error);
  }

  return mapUserProfileExt(data);
};

export const getUserProfileExt = async (userId: string): Promise<UserProfileExt | null> => {
  if (usingMemoryStore) {
    warnMemoryStore();
    return memoryStore.userProfilesExt.get(userId) ?? null;
  }

  const client = getClient();
  const { data, error } = await client
    .from("user_profiles_ext")
    .select("*")
    .eq("user_id", userId)
    .maybeSingle();

  if (error) {
    logAndThrow("getUserProfileExt", error);
  }

  return data ? mapUserProfileExt(data) : null;
};

export const getProfileById = async (id: string): Promise<Profile | null> => {
  if (usingMemoryStore) {
    warnMemoryStore();
    return memoryStore.profiles.get(id) ?? null;
  }

  const client = getClient();

  const { data, error } = await client
    .from("profiles")
    .select("*")
    .eq("id", id)
    .single();

  if (error) {
    if ((error as { code?: string }).code === "PGRST116") {
      return null;
    }
    logAndThrow("getProfileById", error);
  }

  return data ? mapProfile(data) : null;
};

export const getOpportunitiesByUser = async (
  userId: string
): Promise<Opportunity[]> => {
  if (usingMemoryStore) {
    warnMemoryStore();
    const results = Array.from(memoryStore.opportunities.values()).filter(
      (opportunity) => opportunity.userId === userId
    );
    return results.sort((a, b) => {
      const left = a.createdAt ?? "";
      const right = b.createdAt ?? "";
      return right.localeCompare(left);
    });
  }

  const client = getClient();
  const { data, error } = await client
    .from("opportunities")
    .select("*")
    .eq("user_id", userId)
    .order("created_at", { ascending: false });

  if (error) {
    logAndThrow("getOpportunitiesByUser", error);
  }

  return (data ?? []).map(mapOpportunity);
};

export const getOpportunityById = async (
  opportunityId: string
): Promise<Opportunity | null> => {
  if (usingMemoryStore) {
    warnMemoryStore();
    return memoryStore.opportunities.get(opportunityId) ?? null;
  }

  const client = getClient();
  const { data, error } = await client
    .from("opportunities")
    .select("*")
    .eq("id", opportunityId)
    .single();

  if (error) {
    if ((error as { code?: string }).code === "PGRST116") {
      return null;
    }

    logAndThrow("getOpportunityById", error);
  }

  return data ? mapOpportunity(data) : null;
};

export const searchOpportunitiesByEmbedding = async (input: {
  userId?: string;
  embedding: number[];
  limit?: number;
}): Promise<Opportunity[]> => {
  const { userId, embedding, limit = 10 } = input;

  if (!Array.isArray(embedding) || embedding.length === 0) {
    return [];
  }

  if (usingMemoryStore) {
    warnMemoryStore();
    const candidates = Array.from(memoryStore.opportunities.values()).filter((opportunity) => {
      if (userId) {
        return opportunity.userId === userId;
      }
      return true;
    });

    return candidates
      .map((opportunity) => ({
        opportunity,
        similarity: cosineSimilarity(embedding, opportunity.vectorEmbedding ?? []),
      }))
      .sort((a, b) => b.similarity - a.similarity)
      .slice(0, limit)
      .map((entry) => entry.opportunity);
  }

  const client = getClient();
  try {
    const { data, error } = await client.rpc("search_opportunities_by_embedding", {
      query: embedding,
      target_user: userId ?? null,
      limit_count: limit,
    });

    if (error) {
      console.warn("search_opportunities_by_embedding failed", error);
      return [];
    }

    return (data ?? []).map(mapOpportunity);
  } catch (error) {
    console.warn("search_opportunities_by_embedding threw", error);
    return [];
  }
};

export const insertOpportunity = async (
  opportunity: OpportunityInsert
): Promise<Opportunity> => {
  if (usingMemoryStore) {
    warnMemoryStore();
    const timestamp = new Date().toISOString();
    const record: Opportunity = {
      id: opportunity.id,
      userId: opportunity.userId,
      title: opportunity.title,
      description: opportunity.description,
      category: opportunity.category,
      difficulty: opportunity.difficulty,
      estimatedTimeHours: opportunity.estimatedTimeHours,
      estimatedCost: opportunity.estimatedCost,
      vectorEmbedding: opportunity.vectorEmbedding ?? null,
      createdAt: timestamp,
    };

    memoryStore.opportunities.set(record.id, record);
    return record;
  }

  const client = getClient();
  const payload = {
    id: opportunity.id,
    user_id: opportunity.userId,
    title: opportunity.title,
    description: opportunity.description,
    category: opportunity.category,
    difficulty: opportunity.difficulty,
    estimated_time_hours: opportunity.estimatedTimeHours,
    estimated_cost: opportunity.estimatedCost,
    vector_embedding: opportunity.vectorEmbedding,
  };

  const { data, error } = await client
    .from("opportunities")
    .upsert(payload)
    .select()
    .single();

  if (error) {
    logAndThrow("insertOpportunity", error);
  }

  return mapOpportunity(data);
};

export const getPlaybookByOpportunity = async (
  opportunityId: string
): Promise<{ playbook: Playbook | null; steps: PlaybookStep[] }> => {
  if (usingMemoryStore) {
    warnMemoryStore();
    const playbook = Array.from(memoryStore.playbooks.values()).find(
      (candidate) => candidate.opportunityId === opportunityId
    );
    if (!playbook) {
      return { playbook: null, steps: [] };
    }

    const steps = memoryStore.steps.get(playbook.id) ?? [];
    return { playbook, steps: [...steps].sort((a, b) => a.stepNumber - b.stepNumber) };
  }

  const client = getClient();

  const { data: playbookData, error: playbookError } = await client
    .from("playbooks")
    .select("*")
    .eq("opportunity_id", opportunityId)
    .maybeSingle();

  if (playbookError) {
    logAndThrow("getPlaybookByOpportunity.playbook", playbookError);
  }

  if (!playbookData) {
    return { playbook: null, steps: [] };
  }

  const { data: stepsData, error: stepsError } = await client
    .from("playbook_steps")
    .select("*")
    .eq("playbook_id", playbookData.id)
    .order("step_number", { ascending: true });

  if (stepsError) {
    logAndThrow("getPlaybookByOpportunity.steps", stepsError);
  }

  return {
    playbook: mapPlaybook(playbookData),
    steps: (stepsData ?? []).map(mapPlaybookStep),
  };
};

export const insertPlaybookWithSteps = async (
  playbook: PlaybookInsert,
  steps: PlaybookStepInsert[]
): Promise<{ playbook: Playbook; steps: PlaybookStep[] }> => {
  if (usingMemoryStore) {
    warnMemoryStore();
    const timestamp = new Date().toISOString();
    const record: Playbook = {
      id: playbook.id,
      opportunityId: playbook.opportunityId,
      title: playbook.title,
      summary: playbook.summary,
      createdAt: timestamp,
    };

    memoryStore.playbooks.set(record.id, record);

    const mappedSteps: PlaybookStep[] = steps.map((step) => ({
      id: step.id,
      playbookId: step.playbookId,
      stepNumber: step.stepNumber,
      content: step.content,
      createdAt: timestamp,
    }));

    memoryStore.steps.set(record.id, mappedSteps);

    return { playbook: record, steps: mappedSteps.sort((a, b) => a.stepNumber - b.stepNumber) };
  }

  const client = getClient();

  const { data: playbookData, error: playbookError } = await client
    .from("playbooks")
    .upsert({
      id: playbook.id,
      opportunity_id: playbook.opportunityId,
      title: playbook.title,
      summary: playbook.summary,
    })
    .select()
    .single();

  if (playbookError) {
    logAndThrow("insertPlaybookWithSteps.playbook", playbookError);
  }

  if (steps.length > 0) {
    const { error: deleteError } = await client
      .from("playbook_steps")
      .delete()
      .eq("playbook_id", playbook.id);

    if (deleteError) {
      logAndThrow("insertPlaybookWithSteps.deleteSteps", deleteError);
    }

    const { error: insertError } = await client.from("playbook_steps").insert(
      steps.map((step) => ({
        id: step.id,
        playbook_id: step.playbookId,
        step_number: step.stepNumber,
        content: step.content,
      }))
    );

    if (insertError) {
      logAndThrow("insertPlaybookWithSteps.insertSteps", insertError);
    }
  }

  const { steps: mappedSteps } = await getPlaybookByOpportunity(
    playbook.opportunityId
  );

  return {
    playbook: mapPlaybook(playbookData),
    steps: mappedSteps,
  };
};

export const insertFeedback = async (
  feedback: FeedbackInsert
): Promise<FeedbackLog> => {
  if (usingMemoryStore) {
    warnMemoryStore();
    const timestamp = new Date().toISOString();
    const record: FeedbackLog = {
      id: feedback.id,
      opportunityId: feedback.opportunityId,
      rating: feedback.rating,
      feedback: feedback.feedback,
      createdAt: timestamp,
    };

    const existing = memoryStore.feedback.get(feedback.opportunityId) ?? [];
    existing.push(record);
    memoryStore.feedback.set(feedback.opportunityId, existing);
    return record;
  }

  const client = getClient();

  const { data, error } = await client
    .from("feedback_logs")
    .insert({
      id: feedback.id,
      opportunity_id: feedback.opportunityId,
      rating: feedback.rating,
      feedback: feedback.feedback,
    })
    .select()
    .single();

  if (error) {
    logAndThrow("insertFeedback", error);
  }

  return mapFeedback(data);
};

export const getOpportunityDetailFromDb = async (
  opportunityId: string
): Promise<OpportunityDetailCore | null> => {
  if (usingMemoryStore) {
    warnMemoryStore();
    const opportunity = memoryStore.opportunities.get(opportunityId);
    if (!opportunity) {
      return null;
    }

    const playbook = Array.from(memoryStore.playbooks.values()).find(
      (candidate) => candidate.opportunityId === opportunityId
    );
    if (!playbook) {
      return null;
    }

    const steps = memoryStore.steps.get(playbook.id) ?? [];

    return {
      opportunity,
      playbook,
      steps: [...steps].sort((a, b) => a.stepNumber - b.stepNumber),
    };
  }

  const opportunity = await getOpportunityById(opportunityId);
  if (!opportunity) {
    return null;
  }

  const { playbook, steps } = await getPlaybookByOpportunity(opportunityId);
  if (!playbook) {
    return null;
  }

  return {
    opportunity,
    playbook,
    steps,
  };
};

export const updateOpportunityEmbedding = async (
  opportunityId: string,
  embedding: number[]
): Promise<void> => {
  if (usingMemoryStore) {
    warnMemoryStore();
    const existing = memoryStore.opportunities.get(opportunityId);
    if (existing) {
      memoryStore.opportunities.set(opportunityId, {
        ...existing,
        vectorEmbedding: [...embedding],
      });
    }
    return;
  }

  const client = getClient();
  const { error } = await client
    .from("opportunities")
    .update({ vector_embedding: embedding })
    .eq("id", opportunityId);

  if (error) {
    logAndThrow("updateOpportunityEmbedding", error);
  }
};

export const insertMarketIntelLog = async (
  entry: { source: string; created: number; duplicates: number }
): Promise<void> => {
  if (usingMemoryStore) {
    warnMemoryStore();
    memoryStore.marketIntelLog.push({
      id: generateUuid(),
      source: entry.source,
      created: entry.created,
      duplicates: entry.duplicates,
      loggedAt: new Date().toISOString(),
    });
    return;
  }

  const client = getClient();
  const { error } = await client.from("market_intel_log").insert({
    source: entry.source,
    created: entry.created,
    duplicates: entry.duplicates,
  });

  if (error) {
    logAndThrow("insertMarketIntelLog", error);
  }
};

export const upsertMarketInsightMeta = async (
  meta: { opportunityId: string; source: string; tags: string[]; popularity: number; roiScore?: number }
): Promise<MarketInsightMeta> => {
  if (usingMemoryStore) {
    warnMemoryStore();
    const payload: MarketInsightMeta = {
      opportunityId: meta.opportunityId,
      source: meta.source,
      tags: [...meta.tags],
      popularity: meta.popularity,
      roiScore: meta.roiScore,
      createdAt: new Date().toISOString(),
    };
    memoryStore.marketIntelMeta.set(meta.opportunityId, payload);
    return payload;
  }

  const client = getClient();

  const { data, error } = await client
    .from("market_intel_meta")
    .upsert(
      {
        opportunity_id: meta.opportunityId,
        source: meta.source,
        tags: meta.tags,
        popularity: meta.popularity,
        roi: meta.roiScore ?? null,
      },
      { onConflict: "opportunity_id" }
    )
    .select("*")
    .single();

  if (error) {
    logAndThrow("upsertMarketInsightMeta", error);
  }

  return mapMarketInsightMeta(data);
};

export const getRecentMarketOpportunities = async (
  limit: number
): Promise<Array<{ opportunity: Opportunity; meta: MarketInsightMeta | null }>> => {
  if (usingMemoryStore) {
    warnMemoryStore();
    const metaEntries = Array.from(memoryStore.marketIntelMeta.values())
      .sort((a, b) => (b.createdAt ?? "").localeCompare(a.createdAt ?? ""))
      .slice(0, limit);

    return metaEntries
      .map((meta) => {
        const opportunity = memoryStore.opportunities.get(meta.opportunityId);
        if (!opportunity) {
          return null;
        }
        return { opportunity, meta };
      })
      .filter((entry): entry is { opportunity: Opportunity; meta: MarketInsightMeta } => entry !== null);
  }

  const client = getClient();
  const { data, error } = await client
    .from("market_intel_meta")
    .select("opportunity_id, source, tags, popularity, roi, created_at, opportunities(*)")
    .order("created_at", { ascending: false })
    .limit(limit);

  if (error) {
    logAndThrow("getRecentMarketOpportunities", error);
  }

  const rows = data ?? [];
  return rows
    .map((row: any) => {
      const opportunityRow = row.opportunities;
      if (!opportunityRow) {
        return null;
      }
      return {
        opportunity: mapOpportunity(opportunityRow),
        meta: mapMarketInsightMeta(row),
      };
    })
    .filter((entry): entry is { opportunity: Opportunity; meta: MarketInsightMeta } => entry !== null);
};

export const getMarketInsightMetaSince = async (
  since: Date
): Promise<MarketInsightMeta[]> => {
  if (usingMemoryStore) {
    warnMemoryStore();
    return Array.from(memoryStore.marketIntelMeta.values()).filter((entry) => {
      if (!entry.createdAt) {
        return false;
      }
      return new Date(entry.createdAt).getTime() >= since.getTime();
    });
  }

  const client = getClient();
  const { data, error } = await client
    .from("market_intel_meta")
    .select("*")
    .gte("created_at", since.toISOString());

  if (error) {
    logAndThrow("getMarketInsightMetaSince", error);
  }

  return (data ?? []).map(mapMarketInsightMeta);
};

export const listProducts = async (): Promise<Product[]> => {
  if (usingMemoryStore) {
    warnMemoryStore();
    seedMemoryProducts();
    return Array.from(memoryStore.products.values()).sort((a, b) => a.priceCents - b.priceCents);
  }

  const client = getClient();
  const { data, error } = await client
    .from("products")
    .select("*")
    .order("price_cents", { ascending: true });

  if (error) {
    logAndThrow("listProducts", error);
  }

  return (data ?? []).map(mapProduct);
};

export const getProductById = async (productId: string): Promise<Product | null> => {
  if (usingMemoryStore) {
    warnMemoryStore();
    seedMemoryProducts();
    return memoryStore.products.get(productId) ?? null;
  }

  const client = getClient();
  const { data, error } = await client
    .from("products")
    .select("*")
    .eq("id", productId)
    .maybeSingle();

  if (error) {
    if ((error as { code?: string }).code === "PGRST116") {
      return null;
    }
    logAndThrow("getProductById", error);
  }

  return data ? mapProduct(data) : null;
};

export const getSubscriptionByUser = async (userId: string): Promise<Subscription | null> => {
  if (usingMemoryStore) {
    warnMemoryStore();
    const existing = Array.from(memoryStore.subscriptions.values()).find((entry) => entry.userId === userId);
    if (!existing) {
      return null;
    }
    const product = memoryStore.products.get(existing.productId);
    return {
      ...existing,
      product,
    };
  }

  const client = getClient();
  const { data, error } = await client
    .from("subscriptions")
    .select("*, products(*)")
    .eq("user_id", userId)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  if (error) {
    if ((error as { code?: string }).code === "PGRST116") {
      return null;
    }
    logAndThrow("getSubscriptionByUser", error);
  }

  return data ? mapSubscription(data) : null;
};

export const upsertSubscriptionRecord = async (input: {
  userId: string;
  productId: string;
  status: SubscriptionStatus;
  renewsAt: string | null;
}): Promise<Subscription> => {
  const { userId, productId, status, renewsAt } = input;

  if (usingMemoryStore) {
    warnMemoryStore();
    seedMemoryProducts();
    const timestamp = new Date().toISOString();
    const existing = Array.from(memoryStore.subscriptions.values()).find((entry) => entry.userId === userId);
    const record: Subscription = {
      id: existing?.id ?? generateUuid(),
      userId,
      productId,
      status,
      renewsAt,
      createdAt: existing?.createdAt ?? timestamp,
      product: memoryStore.products.get(productId),
    };
    if (!existing) {
      memoryStore.subscriptions.set(record.id, record);
    } else {
      memoryStore.subscriptions.set(existing.id, { ...record, id: existing.id });
    }
    return record;
  }

  const client = getClient();
  const existing = await getSubscriptionByUser(userId);
  if (existing) {
    const { data, error } = await client
      .from("subscriptions")
      .update({
        product_id: productId,
        status,
        renews_at: renewsAt,
      })
      .eq("id", existing.id)
      .select("*, products(*)")
      .single();

    if (error) {
      logAndThrow("upsertSubscriptionRecord.update", error);
    }

    return mapSubscription(data);
  }

  const { data, error } = await client
    .from("subscriptions")
    .insert({
      user_id: userId,
      product_id: productId,
      status,
      renews_at: renewsAt,
    })
    .select("*, products(*)")
    .single();

  if (error) {
    logAndThrow("upsertSubscriptionRecord.insert", error);
  }

  return mapSubscription(data);
};

export const updateSubscriptionStatus = async (
  userId: string,
  status: SubscriptionStatus,
  renewsAt: string | null = null
): Promise<Subscription | null> => {
  if (usingMemoryStore) {
    warnMemoryStore();
    const existing = Array.from(memoryStore.subscriptions.values()).find((entry) => entry.userId === userId);
    if (!existing) {
      return null;
    }
    const updated: Subscription = {
      ...existing,
      status,
      renewsAt,
    };
    memoryStore.subscriptions.set(existing.id, updated);
    return {
      ...updated,
      product: memoryStore.products.get(updated.productId) ?? updated.product,
    };
  }

  const client = getClient();
  const existing = await getSubscriptionByUser(userId);
  if (!existing) {
    return null;
  }

  const { data, error } = await client
    .from("subscriptions")
    .update({
      status,
      renews_at: renewsAt,
    })
    .eq("id", existing.id)
    .select("*, products(*)")
    .single();

  if (error) {
    logAndThrow("updateSubscriptionStatus", error);
  }

  return mapSubscription(data);
};

export const insertRevenueEvent = async (event: {
  userId: string | null;
  opportunityId: string | null;
  amountCents: number;
  type: RevenueEvent["type"];
}): Promise<RevenueEvent> => {
  if (usingMemoryStore) {
    warnMemoryStore();
    const record: RevenueEvent = {
      id: generateUuid(),
      userId: event.userId,
      opportunityId: event.opportunityId,
      amountCents: event.amountCents,
      type: event.type,
      timestamp: new Date().toISOString(),
    };
    memoryStore.revenueEvents.push(record);
    return record;
  }

  const client = getClient();
  const { data, error } = await client
    .from("revenue_events")
    .insert({
      user_id: event.userId,
      opportunity_id: event.opportunityId,
      amount_cents: event.amountCents,
      type: event.type,
    })
    .select("*")
    .single();

  if (error) {
    logAndThrow("insertRevenueEvent", error);
  }

  return mapRevenueEvent(data);
};

export const replaceAffiliateLinks = async (
  opportunityId: string,
  links: Array<{ url: string; commissionRate: number; source: string }>
): Promise<AffiliateLink[]> => {
  if (usingMemoryStore) {
    warnMemoryStore();
    const timestamp = new Date().toISOString();
    const records: AffiliateLink[] = links.map((link) => ({
      id: generateUuid(),
      opportunityId,
      url: link.url,
      commissionRate: link.commissionRate,
      source: link.source,
      createdAt: timestamp,
    }));
    memoryStore.affiliateLinks.set(opportunityId, records);
    return records;
  }

  const client = getClient();
  const { error: deleteError } = await client
    .from("affiliate_links")
    .delete()
    .eq("opportunity_id", opportunityId);

  if (deleteError) {
    logAndThrow("replaceAffiliateLinks.delete", deleteError);
  }

  if (links.length === 0) {
    return [];
  }

  const insertPayload = links.map((link) => ({
    id: generateUuid(),
    opportunity_id: opportunityId,
    url: link.url,
    commission_rate: link.commissionRate,
    source: link.source,
  }));

  const { data, error: insertError } = await client
    .from("affiliate_links")
    .insert(insertPayload)
    .select("*");

  if (insertError) {
    logAndThrow("replaceAffiliateLinks.insert", insertError);
  }

  return (data ?? []).map(mapAffiliateLink);
};

export const getAffiliateLinksByOpportunity = async (
  opportunityId: string
): Promise<AffiliateLink[]> => {
  if (usingMemoryStore) {
    warnMemoryStore();
    return [...(memoryStore.affiliateLinks.get(opportunityId) ?? [])].sort(
      (a, b) => b.commissionRate - a.commissionRate
    );
  }

  const client = getClient();
  const { data, error } = await client
    .from("affiliate_links")
    .select("*")
    .eq("opportunity_id", opportunityId)
    .order("commission_rate", { ascending: false });

  if (error) {
    logAndThrow("getAffiliateLinksByOpportunity", error);
  }

  return (data ?? []).map(mapAffiliateLink);
};

export interface UserSkillSummary {
  id: string;
  skill: Skill;
  proficiency: number;
}

export interface OpportunitySkillSummary {
  id: string;
  opportunityId: string;
  skill: Skill;
  importance: number;
}

export const ensureSkills = async (names: string[]): Promise<Skill[]> => {
  const normalized = Array.from(
    new Set(
      names
        .map((name) => normaliseSkillName(name))
        .filter((name) => name.length > 0)
    )
  );

  if (normalized.length === 0) {
    return [];
  }

  if (usingMemoryStore) {
    warnMemoryStore();
    const timestamp = new Date().toISOString();
    const results: Skill[] = [];

    for (const name of normalized) {
      let existing = Array.from(memoryStore.skills.values()).find((skill) => skill.name === name) ?? null;
      if (!existing) {
        existing = {
          id: generateUuid(),
          name,
          createdAt: timestamp,
        };
        memoryStore.skills.set(existing.id, existing);
      }
      results.push(existing);
    }

    return results;
  }

  const client = getClient();
  const upsertPayload = normalized.map((name) => ({ name }));

  const { error: upsertError } = await client
    .from("skills")
    .upsert(upsertPayload, { onConflict: "name" });

  if (upsertError) {
    logAndThrow("ensureSkills.upsert", upsertError);
  }

  const { data, error: selectError } = await client
    .from("skills")
    .select("*")
    .in("name", normalized);

  if (selectError) {
    logAndThrow("ensureSkills.select", selectError);
  }

  return (data ?? []).map(mapSkill);
};

export const replaceUserSkills = async (
  userId: string,
  entries: Array<{ skillId: string; proficiency: number }>
): Promise<UserSkill[]> => {
  const safeEntries = entries.map((entry) => ({
    skillId: entry.skillId,
    proficiency: Math.min(Math.max(Math.round(entry.proficiency), 1), 5),
  }));

  if (usingMemoryStore) {
    warnMemoryStore();
    const timestamp = new Date().toISOString();
    const payload: UserSkill[] = safeEntries.map((entry) => ({
      id: generateUuid(),
      userId,
      skillId: entry.skillId,
      proficiency: entry.proficiency,
      createdAt: timestamp,
    }));

    memoryStore.userSkills.set(userId, payload);
    return payload;
  }

  const client = getClient();

  const { error: deleteError } = await client
    .from("user_skills")
    .delete()
    .eq("user_id", userId);

  if (deleteError) {
    logAndThrow("replaceUserSkills.delete", deleteError);
  }

  if (safeEntries.length > 0) {
    const insertRows = safeEntries.map((entry) => ({
      user_id: userId,
      skill_id: entry.skillId,
      proficiency: entry.proficiency,
    }));

    const { error: insertError } = await client
      .from("user_skills")
      .insert(insertRows);

    if (insertError) {
      logAndThrow("replaceUserSkills.insert", insertError);
    }
  }

  const { data, error: selectError } = await client
    .from("user_skills")
    .select("*")
    .eq("user_id", userId);

  if (selectError) {
    logAndThrow("replaceUserSkills.select", selectError);
  }

  return (data ?? []).map(mapUserSkill);
};

export const replaceOpportunitySkills = async (
  opportunityId: string,
  entries: Array<{ skillId: string; importance: number }>
): Promise<OpportunitySkill[]> => {
  const safeEntries = entries.map((entry) => ({
    skillId: entry.skillId,
    importance: Math.min(Math.max(Math.round(entry.importance), 1), 5),
  }));

  if (usingMemoryStore) {
    warnMemoryStore();
    const timestamp = new Date().toISOString();
    const payload: OpportunitySkill[] = safeEntries.map((entry) => ({
      id: generateUuid(),
      opportunityId,
      skillId: entry.skillId,
      importance: entry.importance,
      createdAt: timestamp,
    }));

    memoryStore.opportunitySkills.set(opportunityId, payload);
    return payload;
  }

  const client = getClient();

  const { error: deleteError } = await client
    .from("opportunity_skills")
    .delete()
    .eq("opportunity_id", opportunityId);

  if (deleteError) {
    logAndThrow("replaceOpportunitySkills.delete", deleteError);
  }

  if (safeEntries.length > 0) {
    const insertRows = safeEntries.map((entry) => ({
      opportunity_id: opportunityId,
      skill_id: entry.skillId,
      importance: entry.importance,
    }));

    const { error: insertError } = await client
      .from("opportunity_skills")
      .insert(insertRows);

    if (insertError) {
      logAndThrow("replaceOpportunitySkills.insert", insertError);
    }
  }

  const { data, error: selectError } = await client
    .from("opportunity_skills")
    .select("*")
    .eq("opportunity_id", opportunityId);

  if (selectError) {
    logAndThrow("replaceOpportunitySkills.select", selectError);
  }

  return (data ?? []).map(mapOpportunitySkill);
};

export const getUserSkillSummaries = async (
  userId: string
): Promise<UserSkillSummary[]> => {
  if (usingMemoryStore) {
    warnMemoryStore();
    const entries = memoryStore.userSkills.get(userId) ?? [];
    return entries
      .map((entry) => {
        const skill = memoryStore.skills.get(entry.skillId);
        if (!skill) {
          return null;
        }
        return {
          id: entry.id,
          skill,
          proficiency: entry.proficiency,
        } satisfies UserSkillSummary;
      })
      .filter((entry): entry is UserSkillSummary => entry !== null);
  }

  const client = getClient();

  const { data, error } = await client
    .from("user_skills")
    .select("id, user_id, skill_id, proficiency, created_at, skills(id, name, created_at)")
    .eq("user_id", userId);

  if (error) {
    logAndThrow("getUserSkillSummaries", error);
  }

  return (data ?? [])
    .map((row: any) => {
      const skillRow = row.skills;
      if (!skillRow) {
        return null;
      }
      return {
        id: row.id,
        skill: mapSkill(skillRow),
        proficiency: row.proficiency,
      } satisfies UserSkillSummary;
    })
    .filter((entry): entry is UserSkillSummary => entry !== null);
};

export const getOpportunitySkillSummaries = async (
  opportunityIds: string[]
): Promise<OpportunitySkillSummary[]> => {
  const uniqueIds = Array.from(new Set(opportunityIds.filter((id) => id)));
  if (uniqueIds.length === 0) {
    return [];
  }

  if (usingMemoryStore) {
    warnMemoryStore();
    const results: OpportunitySkillSummary[] = [];
    uniqueIds.forEach((opportunityId) => {
      const entries = memoryStore.opportunitySkills.get(opportunityId) ?? [];
      entries.forEach((entry) => {
        const skill = memoryStore.skills.get(entry.skillId);
        if (!skill) {
          return;
        }
        results.push({
          id: entry.id,
          opportunityId,
          skill,
          importance: entry.importance,
        });
      });
    });
    return results;
  }

  const client = getClient();

  const { data, error } = await client
    .from("opportunity_skills")
    .select("id, opportunity_id, skill_id, importance, created_at, skills(id, name, created_at)")
    .in("opportunity_id", uniqueIds);

  if (error) {
    logAndThrow("getOpportunitySkillSummaries", error);
  }

  return (data ?? [])
    .map((row: any) => {
      const skillRow = row.skills;
      if (!skillRow) {
        return null;
      }
      return {
        id: row.id,
        opportunityId: row.opportunity_id,
        skill: mapSkill(skillRow),
        importance: row.importance,
      } satisfies OpportunitySkillSummary;
    })
    .filter((entry): entry is OpportunitySkillSummary => entry !== null);
};

export const insertCommunityOpportunity = async (
  input: {
    userId: string;
    title: string;
    description: string;
    steps: string[];
    skills: string[];
    roi: number | null;
    difficulty: number | null;
    embedding: number[] | null;
  }
): Promise<CommunityOpportunity> => {
  if (usingMemoryStore) {
    warnMemoryStore();
    const timestamp = new Date().toISOString();
    const id = generateUuid();
    const record: CommunityOpportunity = {
      id,
      userId: input.userId,
      title: input.title,
      description: input.description,
      steps: [...input.steps],
      skills: [...input.skills],
      roi: input.roi,
      difficulty: input.difficulty,
      embedding: input.embedding ? [...input.embedding] : null,
      createdAt: timestamp,
    };
    memoryStore.communityOpportunities.set(id, record);
    const stats = computeMemoryReviewStats(id);
    return {
      ...record,
      averageRating: stats.averageRating,
      reviewCount: stats.reviewCount,
    };
  }

  const client = getClient();
  const { data, error } = await client
    .from("community_opportunities")
    .insert({
      id: generateUuid(),
      user_id: input.userId,
      title: input.title,
      description: input.description,
      steps: input.steps,
      skills: input.skills,
      roi: input.roi,
      difficulty: input.difficulty,
      embedding: input.embedding,
    })
    .select("*")
    .single();

  if (error) {
    logAndThrow("insertCommunityOpportunity", error);
  }

  const mapped = mapCommunityOpportunity(data);
  const stats = await getReviewStatsForOpportunityIds([mapped.id]);
  const stat = stats.get(mapped.id) ?? { averageRating: null, reviewCount: 0 } satisfies ReviewStats;
  return {
    ...mapped,
    averageRating: stat.averageRating,
    reviewCount: stat.reviewCount,
  };
};

export const listCommunityOpportunities = async (): Promise<CommunityOpportunity[]> => {
  if (usingMemoryStore) {
    warnMemoryStore();
    const entries = Array.from(memoryStore.communityOpportunities.values());
    return entries
      .map((entry) => {
        const stats = computeMemoryReviewStats(entry.id);
        return {
          ...entry,
          averageRating: stats.averageRating,
          reviewCount: stats.reviewCount,
        } satisfies CommunityOpportunity;
      })
      .sort((a, b) => {
        const aTime = a.createdAt ? Date.parse(a.createdAt) : 0;
        const bTime = b.createdAt ? Date.parse(b.createdAt) : 0;
        return bTime - aTime;
      });
  }

  const client = getClient();
  const { data, error } = await client
    .from("community_opportunities")
    .select("*")
    .order("created_at", { ascending: false });

  if (error) {
    logAndThrow("listCommunityOpportunities", error);
  }

  const mapped = (data ?? []).map(mapCommunityOpportunity);
  const stats = await getReviewStatsForOpportunityIds(mapped.map((entry) => entry.id));
  return mapped.map((entry) => {
    const stat = stats.get(entry.id) ?? { averageRating: null, reviewCount: 0 } satisfies ReviewStats;
    return {
      ...entry,
      averageRating: stat.averageRating,
      reviewCount: stat.reviewCount,
    } satisfies CommunityOpportunity;
  });
};

export const getCommunityOpportunityById = async (id: string): Promise<CommunityOpportunity | null> => {
  if (usingMemoryStore) {
    warnMemoryStore();
    const entry = memoryStore.communityOpportunities.get(id);
    if (!entry) {
      return null;
    }
    const stats = computeMemoryReviewStats(id);
    return {
      ...entry,
      averageRating: stats.averageRating,
      reviewCount: stats.reviewCount,
    } satisfies CommunityOpportunity;
  }

  const client = getClient();
  const { data, error } = await client
    .from("community_opportunities")
    .select("*")
    .eq("id", id)
    .maybeSingle();

  if (error) {
    logAndThrow("getCommunityOpportunityById", error);
  }

  if (!data) {
    return null;
  }

  const mapped = mapCommunityOpportunity(data);
  const stats = await getReviewStatsForOpportunityIds([mapped.id]);
  const stat = stats.get(mapped.id) ?? { averageRating: null, reviewCount: 0 } satisfies ReviewStats;
  return {
    ...mapped,
    averageRating: stat.averageRating,
    reviewCount: stat.reviewCount,
  };
};

export const getCommunityOpportunitiesByUser = async (userId: string): Promise<CommunityOpportunity[]> => {
  if (usingMemoryStore) {
    warnMemoryStore();
    return listCommunityOpportunities().then((entries) => entries.filter((entry) => entry.userId === userId));
  }

  const client = getClient();
  const { data, error } = await client
    .from("community_opportunities")
    .select("*")
    .eq("user_id", userId)
    .order("created_at", { ascending: false });

  if (error) {
    logAndThrow("getCommunityOpportunitiesByUser", error);
  }

  const mapped = (data ?? []).map(mapCommunityOpportunity);
  const stats = await getReviewStatsForOpportunityIds(mapped.map((entry) => entry.id));
  return mapped.map((entry) => {
    const stat = stats.get(entry.id) ?? { averageRating: null, reviewCount: 0 } satisfies ReviewStats;
    return {
      ...entry,
      averageRating: stat.averageRating,
      reviewCount: stat.reviewCount,
    } satisfies CommunityOpportunity;
  });

};

export const createAgentJob = async (input: {
    userId: string;
    opportunityId: string;
    status?: AgentJobStatus;
    progress?: number;
    log?: string;
  }): Promise<AgentJob> => {
    const status = input.status ?? "queued";
    const progress = clampProgress(input.progress ?? 0);
    const log = input.log ?? "";
    const id = generateUuid();

    if (usingMemoryStore) {
      warnMemoryStore();
      const timestamp = new Date().toISOString();
      const job: AgentJob = {
        id,
        userId: input.userId,
        opportunityId: input.opportunityId,
        status,
        progress,
        log,
        createdAt: timestamp,
        updatedAt: timestamp,
      };

      memoryStore.agentJobs.set(id, job);
      if (!memoryStore.agentOutputs.has(id)) {
        memoryStore.agentOutputs.set(id, []);
      }
      return job;
    }

    const client = getClient();
    const { data, error } = await client
      .from("agent_jobs")
      .insert({
        id,
        user_id: input.userId,
        opportunity_id: input.opportunityId,
        status,
        progress,
        log,
      })
      .select("*")
      .single();

    if (error) {
      logAndThrow("createAgentJob", error);
    }

    return mapAgentJob(data);
  };

export const updateAgentJob = async (
    id: string,
    updates: Partial<{ status: AgentJobStatus; progress: number; log: string }>
  ): Promise<AgentJob | null> => {
    if (!updates || Object.keys(updates).length === 0) {
      return getAgentJob(id);
    }

    if (usingMemoryStore) {
      warnMemoryStore();
      const existing = memoryStore.agentJobs.get(id);
      if (!existing) {
        return null;
      }

      const next: AgentJob = {
        ...existing,
        status: updates.status ? coerceAgentStatus(updates.status) : existing.status,
        progress: updates.progress !== undefined ? clampProgress(updates.progress) : existing.progress,
        log:
          updates.log !== undefined
            ? updates.log
            : existing.log,
        updatedAt: new Date().toISOString(),
      };

      memoryStore.agentJobs.set(id, next);
      return next;
    }

    const client = getClient();
    const payload: Record<string, unknown> = {};
    if (updates.status) {
      payload.status = updates.status;
    }
    if (updates.progress !== undefined) {
      payload.progress = clampProgress(updates.progress);
    }
    if (updates.log !== undefined) {
      payload.log = updates.log;
    }

    if (Object.keys(payload).length === 0) {
      return getAgentJob(id);
    }

    const { data, error } = await client
      .from("agent_jobs")
      .update(payload)
      .eq("id", id)
      .select("*")
      .maybeSingle();

    if (error) {
      logAndThrow("updateAgentJob", error);
    }

    return data ? mapAgentJob(data) : null;
  };

export const getAgentJob = async (id: string): Promise<AgentJob | null> => {
    if (usingMemoryStore) {
      warnMemoryStore();
      return memoryStore.agentJobs.get(id) ?? null;
    }

    const client = getClient();
    const { data, error } = await client
      .from("agent_jobs")
      .select("*")
      .eq("id", id)
      .maybeSingle();

    if (error) {
      logAndThrow("getAgentJob", error);
    }

    return data ? mapAgentJob(data) : null;
  };

export const listAgentJobsForUser = async (
    userId: string,
    options?: { limit?: number }
  ): Promise<AgentJob[]> => {
    const limit = options?.limit && options.limit > 0 ? options.limit : 50;

    if (usingMemoryStore) {
      warnMemoryStore();
      const entries = Array.from(memoryStore.agentJobs.values()).filter((job) => job.userId === userId);
      return entries
        .sort((a, b) => {
          const left = a.createdAt ?? "";
          const right = b.createdAt ?? "";
          return right.localeCompare(left);
        })
        .slice(0, limit);
    }

    const client = getClient();
    const { data, error } = await client
      .from("agent_jobs")
      .select("*")
      .eq("user_id", userId)
      .order("created_at", { ascending: false })
      .limit(limit);

    if (error) {
      logAndThrow("listAgentJobsForUser", error);
    }

    return (data ?? []).map(mapAgentJob);
  };

export const listQueuedAgentJobs = async (limit = 10): Promise<AgentJob[]> => {
    if (usingMemoryStore) {
      warnMemoryStore();
      const entries = Array.from(memoryStore.agentJobs.values()).filter((job) => job.status === "queued");
      return entries
        .sort((a, b) => {
          const left = a.createdAt ?? "";
          const right = b.createdAt ?? "";
          return left.localeCompare(right);
        })
        .slice(0, limit);
    }

    const client = getClient();
    const { data, error } = await client
      .from("agent_jobs")
      .select("*")
      .eq("status", "queued")
      .order("created_at", { ascending: true })
      .limit(limit);

    if (error) {
      logAndThrow("listQueuedAgentJobs", error);
    }

    return (data ?? []).map(mapAgentJob);
  };

export const appendAgentOutput = async (input: {
    jobId: string;
    step: string;
    output: Record<string, unknown>;
  }): Promise<AgentOutput> => {
    if (usingMemoryStore) {
      warnMemoryStore();
      const timestamp = new Date().toISOString();
      const record: AgentOutput = {
        id: generateUuid(),
        jobId: input.jobId,
        step: input.step,
        output: input.output,
        createdAt: timestamp,
      };

      const existing = memoryStore.agentOutputs.get(input.jobId) ?? [];
      existing.push(record);
      memoryStore.agentOutputs.set(input.jobId, existing);
      return record;
    }

    const client = getClient();
    const { data, error } = await client
      .from("agent_outputs")
      .insert({
        job_id: input.jobId,
        step: input.step,
        output: input.output,
      })
      .select("*")
      .single();

    if (error) {
      logAndThrow("appendAgentOutput", error);
    }

    return mapAgentOutput(data);
  };

export const listAgentOutputs = async (jobId: string): Promise<AgentOutput[]> => {
    if (usingMemoryStore) {
      warnMemoryStore();
      const entries = memoryStore.agentOutputs.get(jobId) ?? [];
      return [...entries].sort((a, b) => {
        const left = a.createdAt ?? "";
        const right = b.createdAt ?? "";
        return left.localeCompare(right);
      });
    }

    const client = getClient();
    const { data, error } = await client
      .from("agent_outputs")
      .select("*")
      .eq("job_id", jobId)
      .order("created_at", { ascending: true });

    if (error) {
      logAndThrow("listAgentOutputs", error);
    }

    return (data ?? []).map(mapAgentOutput);
  };

export const upsertOpportunityReview = async (input: {
  userId: string;
  opportunityId: string;
  rating: number;
  comment?: string | null;
}): Promise<OpportunityReview> => {
  const normalizedRating = Math.min(5, Math.max(1, Math.round(input.rating)));
  const sanitizedComment = input.comment?.trim() ?? null;

  if (usingMemoryStore) {
    warnMemoryStore();
    const timestamp = new Date().toISOString();
    const composite = `${input.userId}:${input.opportunityId}`;
    const existingId = memoryStore.reviewsByComposite.get(composite);

    if (existingId) {
      const existing = memoryStore.opportunityReviews.get(existingId);
      if (existing) {
        const updated: OpportunityReview = {
          ...existing,
          rating: normalizedRating,
          comment: sanitizedComment,
          createdAt: timestamp,
        };
        memoryStore.opportunityReviews.set(existingId, updated);
        return updated;
      }
    }

    const id = generateUuid();
    const record: OpportunityReview = {
      id,
      userId: input.userId,
      opportunityId: input.opportunityId,
      rating: normalizedRating,
      comment: sanitizedComment,
      createdAt: timestamp,
    };

    memoryStore.opportunityReviews.set(id, record);
    memoryStore.reviewsByComposite.set(composite, id);
    const set = memoryStore.reviewsByOpportunity.get(input.opportunityId) ?? new Set<string>();
    set.add(id);
    memoryStore.reviewsByOpportunity.set(input.opportunityId, set);
    return record;
  }

  const client = getClient();
  const { data, error } = await client
    .from("opportunity_reviews")
    .upsert(
      {
        user_id: input.userId,
        opportunity_id: input.opportunityId,
        rating: normalizedRating,
        comment: sanitizedComment,
      },
      { onConflict: "user_id,opportunity_id" }
    )
    .select("*")
    .single();

  if (error) {
    logAndThrow("upsertOpportunityReview", error);
  }

  return mapOpportunityReview(data);
};

export const listOpportunityReviews = async (opportunityId: string): Promise<OpportunityReview[]> => {
  if (usingMemoryStore) {
    warnMemoryStore();
    const reviewIds = memoryStore.reviewsByOpportunity.get(opportunityId);
    if (!reviewIds) {
      return [];
    }
    const entries: OpportunityReview[] = [];
    reviewIds.forEach((id) => {
      const review = memoryStore.opportunityReviews.get(id);
      if (review) {
        entries.push(review);
      }
    });
    return entries.sort((a, b) => {
      const aTime = a.createdAt ? Date.parse(a.createdAt) : 0;
      const bTime = b.createdAt ? Date.parse(b.createdAt) : 0;
      return bTime - aTime;
    });
  }

  const client = getClient();
  const { data, error } = await client
    .from("opportunity_reviews")
    .select("*")
    .eq("opportunity_id", opportunityId)
    .order("created_at", { ascending: false });

  if (error) {
    logAndThrow("listOpportunityReviews", error);
  }

  return (data ?? []).map(mapOpportunityReview);
};

export const getOpportunityReviewByUser = async (
  userId: string,
  opportunityId: string
): Promise<OpportunityReview | null> => {
  if (usingMemoryStore) {
    warnMemoryStore();
    const composite = `${userId}:${opportunityId}`;
    const reviewId = memoryStore.reviewsByComposite.get(composite);
    if (!reviewId) {
      return null;
    }
    return memoryStore.opportunityReviews.get(reviewId) ?? null;
  }

  const client = getClient();
  const { data, error } = await client
    .from("opportunity_reviews")
    .select("*")
    .eq("user_id", userId)
    .eq("opportunity_id", opportunityId)
    .maybeSingle();

  if (error) {
    logAndThrow("getOpportunityReviewByUser", error);
  }

  return data ? mapOpportunityReview(data) : null;
};

export const listRecentOpportunityReviews = async (limit = 20): Promise<OpportunityReview[]> => {
  if (usingMemoryStore) {
    warnMemoryStore();
    const reviews = Array.from(memoryStore.opportunityReviews.values());
    return reviews
      .sort((a, b) => {
        const aTime = a.createdAt ? Date.parse(a.createdAt) : 0;
        const bTime = b.createdAt ? Date.parse(b.createdAt) : 0;
        return bTime - aTime;
      })
      .slice(0, limit);
  }

  const client = getClient();
  const { data, error } = await client
    .from("opportunity_reviews")
    .select("*")
    .order("created_at", { ascending: false })
    .limit(limit);

  if (error) {
    logAndThrow("listRecentOpportunityReviews", error);
  }

  return (data ?? []).map(mapOpportunityReview);
};

export const addFollower = async (followerId: string, followingId: string): Promise<FollowRelationship> => {
  if (followerId === followingId) {
    throw new Error("Cannot follow self");
  }

  if (usingMemoryStore) {
    warnMemoryStore();
    const timestamp = new Date().toISOString();
    const followSet = memoryStore.followers.get(followerId) ?? new Set<string>();
    followSet.add(followingId);
    memoryStore.followers.set(followerId, followSet);

    const reverseSet = memoryStore.followersReverse.get(followingId) ?? new Set<string>();
    reverseSet.add(followerId);
    memoryStore.followersReverse.set(followingId, reverseSet);

    return {
      followerId,
      followingId,
      createdAt: timestamp,
    } satisfies FollowRelationship;
  }

  const client = getClient();
  const { data, error } = await client
    .from("followers")
    .upsert(
      {
        follower_id: followerId,
        following_id: followingId,
      },
      { onConflict: "follower_id,following_id" }
    )
    .select("*")
    .single();

  if (error) {
    logAndThrow("addFollower", error);
  }

  return mapFollowRelationship(data);
};

export const removeFollower = async (followerId: string, followingId: string): Promise<void> => {
  if (usingMemoryStore) {
    warnMemoryStore();
    const followSet = memoryStore.followers.get(followerId);
    if (followSet) {
      followSet.delete(followingId);
      if (followSet.size === 0) {
        memoryStore.followers.delete(followerId);
      }
    }

    const reverseSet = memoryStore.followersReverse.get(followingId);
    if (reverseSet) {
      reverseSet.delete(followerId);
      if (reverseSet.size === 0) {
        memoryStore.followersReverse.delete(followingId);
      }
    }
    return;
  }

  const client = getClient();
  const { error } = await client
    .from("followers")
    .delete()
    .eq("follower_id", followerId)
    .eq("following_id", followingId);

  if (error) {
    logAndThrow("removeFollower", error);
  }
};

export const isFollowing = async (followerId: string, followingId: string): Promise<boolean> => {
  if (usingMemoryStore) {
    warnMemoryStore();
    const followSet = memoryStore.followers.get(followerId);
    return followSet ? followSet.has(followingId) : false;
  }

  const client = getClient();
  const { data, error } = await client
    .from("followers")
    .select("follower_id")
    .eq("follower_id", followerId)
    .eq("following_id", followingId)
    .maybeSingle();

  if (error) {
    logAndThrow("isFollowing", error);
  }

  return !!data;
};

export const listFollowersForUser = async (userId: string): Promise<FollowRelationship[]> => {
  if (usingMemoryStore) {
    warnMemoryStore();
    const reverseSet = memoryStore.followersReverse.get(userId);
    if (!reverseSet) {
      return [];
    }
    return Array.from(reverseSet).map((followerId) => ({
      followerId,
      followingId: userId,
      createdAt: undefined,
    } satisfies FollowRelationship));
  }

  const client = getClient();
  const { data, error } = await client
    .from("followers")
    .select("*")
    .eq("following_id", userId);

  if (error) {
    logAndThrow("listFollowersForUser", error);
  }

  return (data ?? []).map(mapFollowRelationship);
};

export const listFollowingForUser = async (userId: string): Promise<FollowRelationship[]> => {
  if (usingMemoryStore) {
    warnMemoryStore();
    const followSet = memoryStore.followers.get(userId);
    if (!followSet) {
      return [];
    }
    return Array.from(followSet).map((followingId) => ({
      followerId: userId,
      followingId,
      createdAt: undefined,
    } satisfies FollowRelationship));
  }

  const client = getClient();
  const { data, error } = await client
    .from("followers")
    .select("*")
    .eq("follower_id", userId);

  if (error) {
    logAndThrow("listFollowingForUser", error);
  }

  return (data ?? []).map(mapFollowRelationship);
};

export const getFollowerCounts = async (userIds: string[]): Promise<Map<string, number>> => {
  const stats = new Map<string, number>();
  const unique = Array.from(new Set(userIds.filter((id) => id)));

  if (unique.length === 0) {
    return stats;
  }

  if (usingMemoryStore) {
    warnMemoryStore();
    unique.forEach((userId) => {
      const reverseSet = memoryStore.followersReverse.get(userId);
      stats.set(userId, reverseSet ? reverseSet.size : 0);
    });
    return stats;
  }

  const client = getClient();
  const { data, error } = await client
    .from("followers")
    .select("following_id, follower_id")
    .in("following_id", unique);

  if (error) {
    logAndThrow("getFollowerCounts", error);
  }

  (data ?? []).forEach((row: any) => {
    const followingId = row.following_id;
    if (!followingId) {
      return;
    }
    stats.set(followingId, (stats.get(followingId) ?? 0) + 1);
  });

  unique.forEach((userId) => {
    if (!stats.has(userId)) {
      stats.set(userId, 0);
    }
  });

  return stats;
};
