import {
  getProfileById,
  getUserSkillSummaries,
  getOpportunitySkillSummaries,
  type UserSkillSummary,
  type OpportunitySkillSummary,
} from "./db";
import { getOpportunityFeed } from "./opportunityGenerator";
import type { RankedOpportunity } from "../types";
import { listCommunityOpportunities } from "./marketplace";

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

const MAX_OPPORTUNITY_NODES = 8;

const formatLabel = (value: string): string => {
  return value
    .split(/\s+/)
    .filter((part) => part.length > 0)
    .map((part) => part.slice(0, 1).toUpperCase() + part.slice(1))
    .join(" ");
};

const buildOpportunityNodes = (opportunities: RankedOpportunity[]): GraphNode[] => {
  return opportunities.map((opportunity) => ({
    id: opportunity.id,
    type: "opportunity" as const,
    label: opportunity.title,
    score: opportunity.score,
    returnOnEffort: opportunity.returnOnEffort,
  }));
};

export async function buildOpportunityGraphForUser(userId: string): Promise<OpportunityGraph> {
  const profile = await getProfileById(userId);
  if (!profile) {
    return { nodes: [], edges: [] };
  }

  const nodes: GraphNode[] = [
    {
      id: userId,
      type: "user",
      label: profile.name || "You",
    },
  ];
  const edges: GraphEdge[] = [];
  const creatorNodeMap = new Map<string, GraphNode>();
  const communityNodeMap = new Map<string, GraphNode>();

  let opportunityFeed: RankedOpportunity[] = [];
  try {
    opportunityFeed = await getOpportunityFeed(userId);
  } catch (error) {
    console.warn(`[OpportunityGraph] Failed to generate opportunity feed for ${userId}`, error);
  }

  const topOpportunities = opportunityFeed.slice(0, MAX_OPPORTUNITY_NODES);
  nodes.push(...buildOpportunityNodes(topOpportunities));

  const opportunityIds = topOpportunities.map((entry) => entry.id);

  let userSkills: UserSkillSummary[] = [];
  let opportunitySkills: OpportunitySkillSummary[] = [];

  try {
    [userSkills, opportunitySkills] = await Promise.all([
      getUserSkillSummaries(userId),
      getOpportunitySkillSummaries(opportunityIds),
    ]);
  } catch (error) {
    console.warn(`[OpportunityGraph] Failed to load skill relationships for ${userId}`, error);
  }

  const skillNodeMap = new Map<string, GraphNode>();

  const ensureSkillNode = (skillId: string, label: string): GraphNode => {
    const existing = skillNodeMap.get(skillId);
    if (existing) {
      return existing;
    }

    const node: GraphNode = {
      id: skillId,
      type: "skill",
      label: formatLabel(label),
    };
    skillNodeMap.set(skillId, node);
    nodes.push(node);
    return node;
  };

  const opportunityIndex = new Map(topOpportunities.map((item) => [item.id, item]));

  userSkills.forEach((entry) => {
    const node = ensureSkillNode(entry.skill.id, entry.skill.name);
    edges.push({
      id: `user-skill-${userId}-${entry.skill.id}`,
      from: userId,
      to: node.id,
      weight: Math.min(10, Math.max(1, entry.proficiency * 2)),
      label: `Proficiency ${entry.proficiency}/5`,
    });
  });

  opportunitySkills.forEach((entry) => {
    if (!opportunityIndex.has(entry.opportunityId)) {
      return;
    }
    const skillNode = ensureSkillNode(entry.skill.id, entry.skill.name);
    edges.push({
      id: `skill-opportunity-${entry.skill.id}-${entry.opportunityId}`,
      from: skillNode.id,
      to: entry.opportunityId,
      weight: Math.min(10, Math.max(1, entry.importance * 2)),
      label: `Importance ${entry.importance}/5`,
    });
  });

  const userSkillNames = new Set(userSkills.map((entry) => entry.skill.name.toLowerCase()));

  const ensureCreatorNode = (creatorId: string, label: string): GraphNode => {
    const existing = creatorNodeMap.get(creatorId);
    if (existing) {
      return existing;
    }

    const node: GraphNode = {
      id: `creator-${creatorId}`,
      type: "creator",
      label,
    };
    creatorNodeMap.set(creatorId, node);
    nodes.push(node);
    return node;
  };

  const ensureCommunityNode = (opportunityId: string, label: string): GraphNode => {
    const existing = communityNodeMap.get(opportunityId);
    if (existing) {
      return existing;
    }

    const node: GraphNode = {
      id: `community-${opportunityId}`,
      type: "community_opportunity",
      label,
    };
    communityNodeMap.set(opportunityId, node);
    nodes.push(node);
    return node;
  };

  const addEdgeIfMissing = (edge: GraphEdge) => {
    if (edges.some((existing) => existing.id === edge.id)) {
      return;
    }
    edges.push(edge);
  };

  try {
    const communityListings = await listCommunityOpportunities({ filter: "trending", viewerId: userId });
    const topCommunity = communityListings.slice(0, 6);

    topCommunity.forEach((listing, index) => {
      const creatorId = listing.opportunity.userId;
      const creatorLabel = listing.creator?.name ?? `Creator ${index + 1}`;
      const opportunityLabel = listing.opportunity.title;
      const creatorNode = ensureCreatorNode(creatorId, creatorLabel);
      const communityNode = ensureCommunityNode(listing.opportunity.id, opportunityLabel);

      const followerCount = listing.followerCount ?? 0;
      const isFollowingCreator = listing.isFollowing;
      const socialWeight = isFollowingCreator
        ? 10
        : Math.max(2, Math.min(8, Math.log2(followerCount + 2) * 2));

      addEdgeIfMissing({
        id: `user-creator-${userId}-${creatorId}`,
        from: userId,
        to: creatorNode.id,
        weight: Math.round(socialWeight),
        label: isFollowingCreator ? "Following" : `Follower influence ${followerCount}`,
      });

      const overlap = listing.opportunity.skills
        .map((skill) => skill.toLowerCase())
        .filter((skill) => userSkillNames.has(skill));
      const skillWeight = overlap.length > 0 ? Math.min(10, overlap.length * 2) : 1;

      addEdgeIfMissing({
        id: `user-community-${userId}-${listing.opportunity.id}`,
        from: userId,
        to: communityNode.id,
        weight: Math.max(1, skillWeight),
        label: overlap.length > 0 ? `Shared skills ${overlap.length}` : "Explore",
      });

      const ratingWeight = listing.opportunity.averageRating ?? 0;
      const reviewCount = listing.opportunity.reviewCount ?? 0;
      const creatorEdgeWeight = Math.max(1, Math.round(ratingWeight * 2 + reviewCount));

      addEdgeIfMissing({
        id: `creator-community-${creatorId}-${listing.opportunity.id}`,
        from: creatorNode.id,
        to: communityNode.id,
        weight: Math.min(10, creatorEdgeWeight),
        label: `Social score ${creatorEdgeWeight}`,
      });
    });
  } catch (error) {
    console.warn(`[OpportunityGraph] Failed to integrate community listings for ${userId}`, error);
  }

  return {
    nodes,
    edges,
  };
}
