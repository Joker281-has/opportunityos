import { FitReport, Opportunity, Profile } from "../types";

export interface OpportunityRankingContext {
  opportunity: Opportunity;
  summary: string;
  steps: string[];
}

export interface RankedOpportunityResult {
  opportunity: Opportunity;
  score: number;
  fitReport: FitReport;
  returnOnEffort: number;
}

const tokenize = (value: string): string[] => {
  return value
    .toLowerCase()
    .split(/[^a-z0-9+]+/)
    .map((token) => token.trim())
    .filter((token) => token.length > 2 && token !== "the" && token !== "and");
};

const normaliseKeyword = (value: string): string => {
  if (!value) {
    return "";
  }
  const lower = value.toLowerCase();
  return lower.slice(0, 1).toUpperCase() + lower.slice(1);
};

const unique = <T>(values: T[]): T[] => {
  const seen = new Set<T>();
  const result: T[] = [];
  for (const value of values) {
    if (!seen.has(value)) {
      seen.add(value);
      result.push(value);
    }
  }
  return result;
};

const computeVectorSimilarity = (a: number[] | null | undefined, b: number[] | null | undefined): number => {
  if (!a || !b || a.length === 0 || b.length === 0 || a.length !== b.length) {
    return 0.5;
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
    return 0.5;
  }

  const similarity = dot / (Math.sqrt(magA) * Math.sqrt(magB));
  return Number.isFinite(similarity) ? (similarity + 1) / 2 : 0.5;
};

const scoreDifficultyFit = (difficulty: Opportunity["difficulty"]): number => {
  switch (difficulty) {
    case "low":
      return 0.85;
    case "medium":
      return 1;
    case "high":
      return 0.7;
    default:
      return 0.8;
  }
};

const scoreTime = (hours: number | null | undefined): number => {
  if (!hours || hours <= 0) {
    return 0.8;
  }
  const normalized = Math.min(Math.max(hours, 1), 120);
  return 1 - (normalized - 1) / 119;
};

const scoreCost = (cost: number | null | undefined): number => {
  if (cost === null || cost === undefined) {
    return 0.8;
  }
  if (cost <= 0) {
    return 1;
  }
  const normalized = Math.min(Math.max(cost, 0), 10000);
  return 1 - normalized / 10000;
};

const buildFitReport = (profile: Profile, context: OpportunityRankingContext): FitReport => {
  const profileSkills = profile.skills.map((skill) => skill.toLowerCase());
  const profileInterests = profile.interests.map((interest) => interest.toLowerCase());

  const corpus = [
    context.opportunity.title,
    context.opportunity.description,
    context.summary,
    ...context.steps,
  ].join(" ");

  const tokens = tokenize(corpus);
  const matchedSkills = profileSkills.filter((skill) => tokens.includes(skill.toLowerCase()));

  const keywordCandidates = unique(tokens)
    .filter((token) => token.length > 3 && !matchedSkills.includes(token))
    .slice(0, 10)
    .map(normaliseKeyword);

  const missingSkills = keywordCandidates.filter((candidate) => {
    const lower = candidate.toLowerCase();
    return !profileSkills.includes(lower);
  });

  let interestScore = 0;
  if (profileInterests.length > 0) {
    const interestMatches = profileInterests.filter((interest) => corpus.toLowerCase().includes(interest));
    interestScore = interestMatches.length / profileInterests.length;
  } else {
    interestScore = 0.5;
  }

  return {
    skillsMatched: unique(matchedSkills.map(normaliseKeyword)),
    missingSkills: unique(missingSkills).slice(0, 6),
    interestAlignmentScore: Math.min(Math.max(interestScore, 0), 1),
  };
};

export const rankOpportunities = (
  profile: Profile,
  contexts: OpportunityRankingContext[],
  profileEmbedding: number[] | null
): RankedOpportunityResult[] => {
  const results: RankedOpportunityResult[] = [];

  contexts.forEach((context) => {
    const fitReport = buildFitReport(profile, context);

    const skillBase = profile.skills.length > 0 ? profile.skills.length : 1;
    const skillMatchScore = fitReport.skillsMatched.length / skillBase;

    const interestScore = fitReport.interestAlignmentScore;
    const difficultyScore = scoreDifficultyFit(context.opportunity.difficulty);
    const timeScore = scoreTime(context.opportunity.estimatedTimeHours);
    const costScore = scoreCost(context.opportunity.estimatedCost);
    const vectorScore = computeVectorSimilarity(profileEmbedding, context.opportunity.vectorEmbedding);

    const alignmentScore = (skillMatchScore + interestScore + vectorScore) / 3;
    const effortScore = (timeScore + costScore) / 2;
    const roiScore = alignmentScore * 0.6 + effortScore * 0.3 + difficultyScore * 0.1;

    const finalScore =
      skillMatchScore * 0.25 +
      interestScore * 0.2 +
      difficultyScore * 0.1 +
      timeScore * 0.15 +
      costScore * 0.1 +
      vectorScore * 0.1 +
      roiScore * 0.1;

    const originPenalty = (() => {
      const haystacks = [
        context.summary,
        context.opportunity.description,
        ...context.steps,
      ];
      return haystacks.some((value) =>
        typeof value === "string" && value.toLowerCase().includes("internal-recursive")
      )
        ? 0.85
        : 1;
    })();

    const boundedScore = Math.round(Math.min(Math.max(finalScore * originPenalty, 0), 1) * 1000) / 10;
    const boundedReturnOnEffort = Math.round(Math.min(Math.max(roiScore * originPenalty, 0), 1) * 1000) / 10;

    results.push({
      opportunity: context.opportunity,
      score: boundedScore,
      returnOnEffort: boundedReturnOnEffort,
      fitReport,
    });
  });

  return results.sort((a, b) => b.score - a.score);
};

export const generateFitReport = (
  profile: Profile,
  context: OpportunityRankingContext
): FitReport => buildFitReport(profile, context);