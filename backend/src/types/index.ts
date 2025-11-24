export type Difficulty = "low" | "medium" | "high";

export interface RoutedOpportunityIdeaPayload {
  id: string;
  title: string;
  description: string;
  category: string;
  difficulty: Difficulty;
  estimated_time_hours: number;
  estimated_cost: number;
  steps: string[];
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

export interface ProfileInput {
  id?: string;
  email: string;
  name: string;
  skills: string[];
  interests: string[];
}

export interface Opportunity {
  id: string;
  userId: string;
  title: string;
  description: string;
  category: string;
  difficulty: Difficulty;
  estimatedTimeHours: number;
  estimatedCost: number | null;
  vectorEmbedding: number[] | null;
  createdAt?: string;
}

export interface OpportunityInsert {
  id: string;
  userId: string;
  title: string;
  description: string;
  category: string;
  difficulty: Difficulty;
  estimatedTimeHours: number;
  estimatedCost: number | null;
  vectorEmbedding: number[] | null;
}

export interface FitReport {
  skillsMatched: string[];
  missingSkills: string[];
  interestAlignmentScore: number;
}

export interface Skill {
  id: string;
  name: string;
  createdAt?: string;
}

export interface UserSkill {
  id: string;
  userId: string;
  skillId: string;
  proficiency: number;
  createdAt?: string;
}

export interface OpportunitySkill {
  id: string;
  opportunityId: string;
  skillId: string;
  importance: number;
  createdAt?: string;
}

export interface RankedOpportunity extends Opportunity {
  score: number;
  returnOnEffort: number;
  fitReport: FitReport;
}

export interface Playbook {
  id: string;
  opportunityId: string;
  title: string;
  summary: string;
  createdAt?: string;
}

export interface PlaybookInsert {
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
  createdAt?: string;
}

export interface PlaybookStepInsert {
  id: string;
  playbookId: string;
  stepNumber: number;
  content: string;
}

export interface FeedbackLog {
  id: string;
  opportunityId: string;
  rating: number;
  feedback: string;
  createdAt?: string;
}

export interface FeedbackInsert {
  id: string;
  opportunityId: string;
  rating: number;
  feedback: string;
}

export interface OpportunityIdea {
  id?: string;
  title: string;
  description: string;
  category?: string;
  difficulty: Difficulty;
  estimatedTimeHours?: number;
  estimatedCost?: number;
  steps: string[];
}

export interface OpportunityDetailCore {
  opportunity: Opportunity;
  playbook: Playbook;
  steps: PlaybookStep[];
}

export interface OpportunityDetail extends OpportunityDetailCore {
  score: number;
  returnOnEffort: number;
  fitReport: FitReport;
}

export interface RawOpportunityInsight {
  title: string;
  description: string;
  tags: string[];
  source: string;
  popularity: number;
}

export interface EnrichedOpportunityInput {
  title: string;
  description: string;
  category: string;
  difficulty: Difficulty;
  estimatedTimeHours: number;
  estimatedCost: number;
  steps: string[];
  summary: string;
  skills: string[];
  tags: string[];
  roiScore: number;
  embedding: number[];
  source: string;
  popularity: number;
}

export interface MarketInsightMeta {
  opportunityId: string;
  source: string;
  tags: string[];
  popularity: number;
  roiScore?: number;
  createdAt?: string;
}

export interface Product {
  id: string;
  name: string;
  description: string;
  priceCents: number;
  interval: "monthly" | "yearly" | "one-time";
  createdAt?: string;
}

export type SubscriptionStatus = "active" | "canceled" | "past_due";

export interface Subscription {
  id: string;
  userId: string;
  productId: string;
  status: SubscriptionStatus;
  renewsAt: string | null;
  createdAt?: string;
  product?: Product;
}

export interface AffiliateLink {
  id: string;
  opportunityId: string;
  url: string;
  commissionRate: number;
  source: string;
  createdAt?: string;
}

export interface RevenueEvent {
  id: string;
  userId: string | null;
  opportunityId: string | null;
  amountCents: number;
  type: "affiliate" | "subscription" | "upgrade";
  timestamp?: string;
}

export type AgentJobStatus = "queued" | "running" | "success" | "failed" | "canceled";

export interface AgentJob {
  id: string;
  userId: string;
  opportunityId: string;
  status: AgentJobStatus;
  progress: number;
  log: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface AgentOutput {
  id: string;
  jobId: string;
  step: string;
  output: Record<string, unknown>;
  createdAt?: string;
}

export interface UserProfileExt {
  userId: string;
  avatarUrl?: string | null;
  bio?: string | null;
  headline?: string | null;
  createdAt?: string;
}

export interface CommunityOpportunityInput {
  title: string;
  description: string;
  steps: string[];
  skills?: string[];
  roi?: number | null;
  difficulty?: number | null;
}

export interface CommunityOpportunity extends CommunityOpportunityInput {
  id: string;
  userId: string;
  skills: string[];
  roi: number | null;
  difficulty: number | null;
  embedding: number[] | null;
  createdAt?: string;
  averageRating?: number | null;
  reviewCount?: number;
}

export interface OpportunityReview {
  id: string;
  userId: string;
  opportunityId: string;
  rating: number;
  comment: string | null;
  createdAt?: string;
}

export interface FollowRelationship {
  followerId: string;
  followingId: string;
  createdAt?: string;
}

export interface DiscoveryPulseCreator {
  userId: string;
  score: number;
  followers: number;
  momentum: number;
  agentSuccessRate: number;
  reviewVelocity: number;
}

export interface DiscoveryPulse {
  creatorRank: DiscoveryPulseCreator[];
  topCreatorsThisWeek: DiscoveryPulseCreator[];
  hotOpportunities: Array<{ opportunityId: string; score: number }>;
  networkInfluence: Array<{ userId: string; influence: number }>;
  socialSimilarity: Array<{ sourceUserId: string; targetUserId: string; similarity: number }>;
  trendingTags: string[];
  generatedAt: string;
}
