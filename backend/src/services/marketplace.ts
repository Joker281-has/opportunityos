import {
  insertCommunityOpportunity,
  listCommunityOpportunities as dbListCommunityOpportunities,
  getCommunityOpportunityById as dbGetCommunityOpportunityById,
  listOpportunityReviews,
  upsertOpportunityReview,
  getOpportunityReviewByUser,
  ensureSkills,
  getProfileById,
  getUserProfileExt,
  getFollowerCounts,
  addFollower,
  removeFollower,
  isFollowing,
  listFollowingForUser,
  listRecentOpportunityReviews,
} from "./db";
import { generateEmbeddingVector } from "./ai";
import type {
  CommunityOpportunity,
  CommunityOpportunityInput,
  OpportunityReview,
  Profile,
  UserProfileExt,
} from "../types";

export type CommunityOpportunityFilter = "trending" | "new" | "top-rated";

export interface CommunityOpportunityListing {
  opportunity: CommunityOpportunity;
  creator: Profile | null;
  creatorProfile: UserProfileExt | null;
  followerCount: number;
  isFollowing: boolean;
}

export interface CommunityOpportunityDetail {
  opportunity: CommunityOpportunity;
  creator: Profile | null;
  creatorProfile: UserProfileExt | null;
  followerCount: number;
  isFollowing: boolean;
  reviews: OpportunityReview[];
  viewerReview: OpportunityReview | null;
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
    latestOpportunity: CommunityOpportunity | null;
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

const STOP_WORDS = new Set([
  "and",
  "the",
  "with",
  "from",
  "into",
  "your",
  "for",
  "that",
  "this",
  "will",
  "have",
  "build",
  "create",
  "design",
  "setup",
  "launch",
  "plan",
  "step",
  "week",
  "start",
  "help",
]);

const TARGET_EMBEDDING_DIMENSION = 768;

const sanitizeText = (value: unknown): string => {
  if (typeof value === "string") {
    return value.trim();
  }
  if (value && typeof value === "number") {
    return value.toString();
  }
  return "";
};

const normalizeSteps = (steps: unknown): string[] => {
  if (!steps) {
    return [];
  }

  if (Array.isArray(steps)) {
    return steps
      .map((step) => sanitizeText(step))
      .filter((step) => step.length > 0)
      .slice(0, 12);
  }

  if (typeof steps === "string") {
    return steps
      .split(/[\r\n]+/)
      .map((step) => sanitizeText(step))
      .filter((step) => step.length > 0)
      .slice(0, 12);
  }

  return [];
};

const normalizeSkills = (skills: unknown): string[] => {
  if (!skills) {
    return [];
  }

  const raw = Array.isArray(skills) ? skills : [skills];
  const normalized = raw
    .map((skill) => sanitizeText(skill).toLowerCase())
    .filter((skill) => skill.length > 0 && !STOP_WORDS.has(skill));

  return Array.from(new Set(normalized)).slice(0, 12);
};

const tokenize = (value: string): string[] => {
  return value
    .toLowerCase()
    .split(/[^a-z0-9+]+/)
    .map((token) => token.trim())
    .filter((token) => token.length > 2 && !STOP_WORDS.has(token));
};

const deriveSkills = (input: { title: string; description: string; steps: string[]; seedSkills: string[] }): string[] => {
  const weights = new Map<string, number>();

  const bump = (skill: string, amount: number) => {
    const key = skill.trim().toLowerCase();
    if (!key || STOP_WORDS.has(key)) {
      return;
    }
    weights.set(key, (weights.get(key) ?? 0) + amount);
  };

  input.seedSkills.forEach((skill) => bump(skill, 8));
  tokenize(input.title).forEach((token) => bump(token, 5));
  tokenize(input.description).forEach((token) => bump(token, 3));
  input.steps.forEach((step) => tokenize(step).forEach((token) => bump(token, 4)));

  const ranked = Array.from(weights.entries())
    .sort((a, b) => b[1] - a[1])
    .map(([skill]) => skill);

  return ranked.slice(0, 12);
};

const normalizeEmbedding = (vector: number[] | null | undefined): number[] | null => {
  if (!vector || vector.length === 0) {
    return null;
  }

  if (vector.length === TARGET_EMBEDDING_DIMENSION) {
    return [...vector];
  }

  if (vector.length > TARGET_EMBEDDING_DIMENSION) {
    return vector.slice(0, TARGET_EMBEDDING_DIMENSION);
  }

  const padded = [...vector];
  while (padded.length < TARGET_EMBEDDING_DIMENSION) {
    padded.push(0);
  }
  return padded;
};

const buildEmbeddingInputs = (input: {
  title: string;
  description: string;
  steps: string[];
}): string[] => {
  return [input.title, input.description, ...input.steps];
};

const prepareInput = (data: CommunityOpportunityInput): Required<CommunityOpportunityInput> => {
  const title = sanitizeText(data.title);
  const description = sanitizeText(data.description);
  const steps = normalizeSteps(data.steps);
  const skills = normalizeSkills(data.skills ?? []);
  const roi = typeof data.roi === "number" && Number.isFinite(data.roi) ? data.roi : null;
  const difficulty = typeof data.difficulty === "number" && Number.isFinite(data.difficulty)
    ? Math.min(5, Math.max(1, Math.round(data.difficulty)))
    : null;

  const safeSteps = steps.length > 0
    ? steps
    : [
        "Define the execution outcome",
        "Outline key actions",
        "Launch and capture insights",
      ];

  return {
    title: title || "Community Opportunity",
    description: description || "Community submitted opportunity",
    steps: safeSteps,
    skills,
    roi,
    difficulty,
  } satisfies Required<CommunityOpportunityInput>;
};

const loadCreatorMeta = async (
  creatorIds: string[],
  viewerId?: string | null
): Promise<Map<string, { profile: Profile | null; ext: UserProfileExt | null; followerCount: number; isFollowing: boolean }>> => {
  const unique = Array.from(new Set(creatorIds.filter((id) => id)));
  const meta = new Map<string, { profile: Profile | null; ext: UserProfileExt | null; followerCount: number; isFollowing: boolean }>();

  if (unique.length === 0) {
    return meta;
  }

  const profiles = await Promise.all(unique.map(async (id) => ({ id, profile: await getProfileById(id) })));
  const profileExt = await Promise.all(unique.map(async (id) => ({ id, ext: await getUserProfileExt(id) })));
  const followerCounts = await getFollowerCounts(unique);

  let followingSet = new Set<string>();
  if (viewerId) {
    const following = await listFollowingForUser(viewerId);
    followingSet = new Set(following.map((entry) => entry.followingId));
  }

  unique.forEach((id) => {
    const profileEntry = profiles.find((entry) => entry.id === id)?.profile ?? null;
    const extEntry = profileExt.find((entry) => entry.id === id)?.ext ?? null;
    const followerCount = followerCounts.get(id) ?? 0;
    const isFollowingCreator = followingSet.has(id);
    meta.set(id, {
      profile: profileEntry,
      ext: extEntry,
      followerCount,
      isFollowing: isFollowingCreator,
    });
  });

  return meta;
};

export const createCommunityOpportunity = async (
  userId: string,
  data: CommunityOpportunityInput
): Promise<CommunityOpportunity> => {
  const prepared = prepareInput(data);
  const derivedSkills = deriveSkills({
    title: prepared.title,
    description: prepared.description,
    steps: prepared.steps,
    seedSkills: prepared.skills,
  });
  const skills = derivedSkills.length > 0 ? derivedSkills : prepared.skills;

  if (skills.length > 0) {
    try {
      await ensureSkills(skills);
    } catch (error) {
      console.warn("[Marketplace] Failed to sync skills", error);
    }
  }

  let embedding: number[] | null = null;
  try {
    const vector = await generateEmbeddingVector(buildEmbeddingInputs(prepared));
    embedding = normalizeEmbedding(vector);
  } catch (error) {
    console.warn("[Marketplace] Failed to generate embedding", error);
  }

  const record = await insertCommunityOpportunity({
    userId,
    title: prepared.title,
    description: prepared.description,
    steps: prepared.steps,
    skills,
    roi: prepared.roi ?? null,
    difficulty: prepared.difficulty ?? null,
    embedding,
  });

  return record;
};

const scoreTrending = (opportunity: CommunityOpportunity): number => {
  const recencyHours = opportunity.createdAt ? (Date.now() - Date.parse(opportunity.createdAt)) / (1000 * 60 * 60) : 0;
  const recencyFactor = recencyHours <= 0 ? 4 : Math.max(0.5, 48 / (recencyHours + 4));
  const reviewCount = opportunity.reviewCount ?? 0;
  const rating = opportunity.averageRating ?? 0;
  return (rating + 1) * (reviewCount + 1) * recencyFactor;
};

const scoreTopRated = (opportunity: CommunityOpportunity): number => {
  const rating = opportunity.averageRating ?? 0;
  const reviewCount = opportunity.reviewCount ?? 0;
  return rating * 10 + reviewCount;
};

export const listCommunityOpportunities = async (
  options?: { filter?: CommunityOpportunityFilter; viewerId?: string | null }
): Promise<CommunityOpportunityListing[]> => {
  const filter = options?.filter ?? "trending";
  const viewerId = options?.viewerId ?? null;
  const opportunities = await dbListCommunityOpportunities();

  let sorted = opportunities.slice();
  if (filter === "new") {
    sorted.sort((a, b) => {
      const aTime = a.createdAt ? Date.parse(a.createdAt) : 0;
      const bTime = b.createdAt ? Date.parse(b.createdAt) : 0;
      return bTime - aTime;
    });
  } else if (filter === "top-rated") {
    sorted.sort((a, b) => scoreTopRated(b) - scoreTopRated(a));
  } else {
    sorted.sort((a, b) => scoreTrending(b) - scoreTrending(a));
  }

  const creatorIds = sorted.map((entry) => entry.userId);
  const meta = await loadCreatorMeta(creatorIds, viewerId);

  return sorted.map((opportunity) => {
    const creatorMeta = meta.get(opportunity.userId);
    return {
      opportunity,
      creator: creatorMeta?.profile ?? null,
      creatorProfile: creatorMeta?.ext ?? null,
      followerCount: creatorMeta?.followerCount ?? 0,
      isFollowing: creatorMeta?.isFollowing ?? false,
    } satisfies CommunityOpportunityListing;
  });
};

export const getCommunityOpportunity = async (
  id: string,
  viewerId?: string | null
): Promise<CommunityOpportunityDetail | null> => {
  const opportunity = await dbGetCommunityOpportunityById(id);
  if (!opportunity) {
    return null;
  }

  const creatorMeta = await loadCreatorMeta([opportunity.userId], viewerId);
  const meta = creatorMeta.get(opportunity.userId);

  const [reviews, viewerReview] = await Promise.all([
    listOpportunityReviews(id),
    viewerId ? getOpportunityReviewByUser(viewerId, id) : Promise.resolve(null),
  ]);

  return {
    opportunity,
    creator: meta?.profile ?? null,
    creatorProfile: meta?.ext ?? null,
    followerCount: meta?.followerCount ?? 0,
    isFollowing: meta?.isFollowing ?? false,
    reviews,
    viewerReview,
  } satisfies CommunityOpportunityDetail;
};

export const reviewOpportunity = async (
  userId: string,
  opportunityId: string,
  rating: number,
  comment?: string | null
): Promise<{ review: OpportunityReview; opportunity: CommunityOpportunity | null }> => {
  const review = await upsertOpportunityReview({ userId, opportunityId, rating, comment });
  const updated = await dbGetCommunityOpportunityById(opportunityId);
  return { review, opportunity: updated };
};

export const toggleFollow = async (
  followerId: string,
  followingId: string
): Promise<{ isFollowing: boolean; followerCount: number }> => {
  const alreadyFollowing = await isFollowing(followerId, followingId);
  if (alreadyFollowing) {
    await removeFollower(followerId, followingId);
  } else {
    await addFollower(followerId, followingId);
  }

  const counts = await getFollowerCounts([followingId]);
  return {
    isFollowing: !alreadyFollowing,
    followerCount: counts.get(followingId) ?? 0,
  };
};

export const getCreatorShowcase = async (
  viewerId: string
): Promise<{
  following: CommunityOpportunityListing[];
  fromFollowing: CommunityOpportunityListing[];
}> => {
  const followingRelationships = await listFollowingForUser(viewerId);
  const followingIds = new Set(followingRelationships.map((entry) => entry.followingId));

  const listings = await listCommunityOpportunities({ filter: "trending", viewerId });

  const followingListings = listings.filter((listing) => followingIds.has(listing.opportunity.userId));
  const fromFollowing = listings.filter((listing) => followingIds.has(listing.opportunity.userId));

  return {
    following: followingListings,
    fromFollowing,
  };
};

export const getSocialFeed = async (viewerId: string): Promise<SocialFeedSnapshot> => {
  const [trending, newest, topRated, allOpportunities, followingRelationships, recentReviews] = await Promise.all([
    listCommunityOpportunities({ filter: "trending", viewerId }),
    listCommunityOpportunities({ filter: "new", viewerId }),
    listCommunityOpportunities({ filter: "top-rated", viewerId }),
    dbListCommunityOpportunities(),
    listFollowingForUser(viewerId),
    listRecentOpportunityReviews(25),
  ]);

  const followingIds = new Set(followingRelationships.map((entry) => entry.followingId));
  const fromFollowing = trending.filter((listing) => followingIds.has(listing.opportunity.userId));

  const recommendedCreators = trending
    .filter((listing) => !followingIds.has(listing.opportunity.userId))
    .filter((listing, index, self) =>
      self.findIndex((candidate) => candidate.opportunity.userId === listing.opportunity.userId) === index
    )
    .slice(0, 6);

  const followerCounts = await getFollowerCounts(allOpportunities.map((entry) => entry.userId));
  const contributorMap = new Map<string, { opportunities: CommunityOpportunity[]; followerCount: number }>();
  allOpportunities.forEach((opportunity) => {
    const entry = contributorMap.get(opportunity.userId) ?? {
      opportunities: [],
      followerCount: followerCounts.get(opportunity.userId) ?? 0,
    };
    entry.opportunities.push(opportunity);
    contributorMap.set(opportunity.userId, entry);
  });

  const topContributors = Array.from(contributorMap.entries())
    .map(([userId, entry]) => ({
      userId,
      followerCount: entry.followerCount,
      opportunityCount: entry.opportunities.length,
      latestOpportunity: entry.opportunities.slice().sort((a, b) => {
        const aTime = a.createdAt ? Date.parse(a.createdAt) : 0;
        const bTime = b.createdAt ? Date.parse(b.createdAt) : 0;
        return bTime - aTime;
      })[0] ?? null,
    }))
    .sort((a, b) => {
      if (b.followerCount === a.followerCount) {
        return (b.latestOpportunity?.createdAt ? Date.parse(b.latestOpportunity.createdAt) : 0) -
          (a.latestOpportunity?.createdAt ? Date.parse(a.latestOpportunity.createdAt) : 0);
      }
      return b.followerCount - a.followerCount;
    })
    .slice(0, 8);

  const opportunityLookup = new Map(allOpportunities.map((entry) => [entry.id, entry]));

  const reviewActivities = recentReviews.slice(0, 15).map((review) => ({
    id: `review-${review.id}`,
    type: "review" as const,
    message: `New review (${review.rating}★) from ${review.userId.slice(0, 6)}`,
    timestamp: review.createdAt ?? new Date().toISOString(),
    opportunityId: review.opportunityId,
    rating: review.rating,
  }));

  const opportunityActivities = newest.slice(0, 10).map((listing) => ({
    id: `opportunity-${listing.opportunity.id}`,
    type: "opportunity" as const,
    message: `${listing.creator?.name ?? "Creator"} published ${listing.opportunity.title}`,
    timestamp: listing.opportunity.createdAt ?? new Date().toISOString(),
    opportunityId: listing.opportunity.id,
  }));

  const activity = [...reviewActivities, ...opportunityActivities].sort((a, b) =>
    Date.parse(b.timestamp) - Date.parse(a.timestamp)
  );

  const highRatedReviews = recentReviews.filter((review) => review.rating >= 4).slice(0, 10);

  const meta = await loadCreatorMeta(Array.from(followingIds), viewerId);
  const followingCreators = Array.from(followingIds).map((id) => {
    const entry = meta.get(id);
    return {
      userId: id,
      profile: entry?.profile ?? null,
      ext: entry?.ext ?? null,
      followerCount: entry?.followerCount ?? 0,
    };
  });

  return {
    followingCreators,
    recommendedCreators,
    topContributors,
    activity,
    newCommunity: newest.slice(0, 6),
    highRatedReviews,
    fromFollowing,
  } satisfies SocialFeedSnapshot;
};
