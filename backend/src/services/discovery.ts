import { listCommunityOpportunities, getFollowerCounts, listAgentJobsForUser } from "./db";
import type { CommunityOpportunity, DiscoveryPulse, DiscoveryPulseCreator } from "../types";

interface CreatorStat {
  creatorId: string;
  opportunities: CommunityOpportunity[];
  followerCount: number;
}

const scoreOpportunityHotness = (opportunity: CommunityOpportunity): number => {
  const createdAt = opportunity.createdAt ? Date.parse(opportunity.createdAt) : 0;
  const ageHours = createdAt > 0 ? (Date.now() - createdAt) / (1000 * 60 * 60) : 720;
  const recency = ageHours <= 0 ? 5 : Math.max(0.5, 72 / (ageHours + 4));
  const rating = opportunity.averageRating ?? 0;
  const reviews = opportunity.reviewCount ?? 0;
  const roi = opportunity.roi ?? 0;
  return recency * (rating + 1) * (reviews + 1) + roi;
};

const aggregateCreatorStats = (
  opportunities: CommunityOpportunity[],
  followerCounts: Map<string, number>
): CreatorStat[] => {
  const map = new Map<string, CreatorStat>();
  opportunities.forEach((opportunity) => {
    const entry = map.get(opportunity.userId) ?? {
      creatorId: opportunity.userId,
      opportunities: [],
      followerCount: followerCounts.get(opportunity.userId) ?? 0,
    } satisfies CreatorStat;
    entry.opportunities.push(opportunity);
    map.set(opportunity.userId, entry);
  });
  return Array.from(map.values());
};

const computeAgentSuccessRates = async (creatorIds: string[]): Promise<Map<string, number>> => {
  const lookup = new Map<string, number>();
  await Promise.all(
    creatorIds.map(async (creatorId) => {
      try {
        const jobs = await listAgentJobsForUser(creatorId, { limit: 20 });
        if (jobs.length === 0) {
          lookup.set(creatorId, 0);
          return;
        }
        const successCount = jobs.filter((job) => job.status === "success").length;
        lookup.set(creatorId, Number.parseFloat((successCount / jobs.length).toFixed(2)));
      } catch (error) {
        console.warn(`[Discovery] Failed to load agent stats for ${creatorId}`, error);
        lookup.set(creatorId, 0);
      }
    })
  );
  return lookup;
};

const computeCreatorRank = (creators: CreatorStat[], agentSuccess: Map<string, number>): DiscoveryPulseCreator[] => {
  return creators
    .map((creator) => {
      const aggregateReviewCount = creator.opportunities.reduce((total, entry) => total + (entry.reviewCount ?? 0), 0);
      const aggregateRating = creator.opportunities.reduce((total, entry) => total + (entry.averageRating ?? 0), 0);
      const hotScore = creator.opportunities.reduce((total, entry) => total + scoreOpportunityHotness(entry), 0);
      const reviewVelocity = aggregateReviewCount / Math.max(1, creator.opportunities.length);
      const successRate = agentSuccess.get(creator.creatorId) ?? 0;
      const momentum = hotScore / Math.max(1, creator.opportunities.length);
      const score =
        hotScore +
        aggregateReviewCount * 2 +
        aggregateRating * 3 +
        creator.followerCount * 4 +
        successRate * 25 +
        reviewVelocity * 5;
      return {
        userId: creator.creatorId,
        score: Number.parseFloat(score.toFixed(2)),
        followers: creator.followerCount,
        momentum: Number.parseFloat(momentum.toFixed(2)),
        agentSuccessRate: Number.parseFloat(successRate.toFixed(2)),
        reviewVelocity: Number.parseFloat(reviewVelocity.toFixed(2)),
      } satisfies DiscoveryPulseCreator;
    })
    .sort((a, b) => b.score - a.score)
    .slice(0, 12);
};

const computeHotOpportunities = (opportunities: CommunityOpportunity[]) => {
  return opportunities
    .map((opportunity) => ({
      opportunityId: opportunity.id,
      score: Number.parseFloat(scoreOpportunityHotness(opportunity).toFixed(2)),
    }))
    .sort((a, b) => b.score - a.score)
    .slice(0, 15);
};

const computeNetworkInfluence = (creators: CreatorStat[]) => {
  return creators
    .map((creator) => ({
      userId: creator.creatorId,
      influence: creator.followerCount + creator.opportunities.reduce((total, entry) => total + (entry.reviewCount ?? 0), 0),
    }))
    .sort((a, b) => b.influence - a.influence)
    .slice(0, 15)
    .map((entry) => ({ ...entry, influence: Number.parseFloat(entry.influence.toFixed(2)) }));
};

const computeSocialSimilarity = (creators: CreatorStat[]) => {
  const similarities: Array<{ sourceUserId: string; targetUserId: string; similarity: number }> = [];
  const limitedCreators = creators.slice(0, 12);

  for (let i = 0; i < limitedCreators.length; i += 1) {
    for (let j = i + 1; j < limitedCreators.length; j += 1) {
      const a = limitedCreators[i];
      const b = limitedCreators[j];
      const aSkills = new Set(a.opportunities.flatMap((opportunity) => opportunity.skills.map((skill) => skill.toLowerCase())));
      const bSkills = new Set(b.opportunities.flatMap((opportunity) => opportunity.skills.map((skill) => skill.toLowerCase())));
      if (aSkills.size === 0 && bSkills.size === 0) {
        continue;
      }
      const intersection = new Set<string>();
      aSkills.forEach((skill) => {
        if (bSkills.has(skill)) {
          intersection.add(skill);
        }
      });
      const unionSize = new Set([...aSkills, ...bSkills]).size;
      if (unionSize === 0) {
        continue;
      }
      const similarity = intersection.size / unionSize;
      if (similarity === 0) {
        continue;
      }
      similarities.push({
        sourceUserId: a.creatorId,
        targetUserId: b.creatorId,
        similarity: Number.parseFloat(similarity.toFixed(2)),
      });
    }
  }

  return similarities.sort((a, b) => b.similarity - a.similarity).slice(0, 20);
};

const computeTrendingTags = (opportunities: CommunityOpportunity[]) => {
  const counts = new Map<string, number>();
  opportunities.forEach((opportunity) => {
    opportunity.skills.forEach((skill) => {
      const key = skill.toLowerCase();
      counts.set(key, (counts.get(key) ?? 0) + 1);
    });
  });

  return Array.from(counts.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 15)
    .map(([tag]) => tag);
};

export const getDiscoveryPulse = async (): Promise<DiscoveryPulse> => {
  const opportunities = await listCommunityOpportunities();
  const creatorIds = Array.from(new Set(opportunities.map((entry) => entry.userId)));
  const followerCounts = await getFollowerCounts(creatorIds);
  const creatorStats = aggregateCreatorStats(opportunities, followerCounts);
  const agentSuccessLookup = await computeAgentSuccessRates(creatorStats.map((entry) => entry.creatorId));
  const rankedCreators = computeCreatorRank(creatorStats, agentSuccessLookup);
  const topCreatorsThisWeek = rankedCreators
    .slice(0, 5)
    .sort((a, b) => b.momentum - a.momentum || b.score - a.score);

  return {
    creatorRank: rankedCreators,
    topCreatorsThisWeek,
    hotOpportunities: computeHotOpportunities(opportunities),
    networkInfluence: computeNetworkInfluence(creatorStats),
    socialSimilarity: computeSocialSimilarity(creatorStats),
    trendingTags: computeTrendingTags(opportunities),
    generatedAt: new Date().toISOString(),
  } satisfies DiscoveryPulse;
};
