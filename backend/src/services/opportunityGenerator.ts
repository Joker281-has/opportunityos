import {
  getOpportunitiesByUser,
  getOpportunityById,
  getOpportunityDetailFromDb,
  getProfileById,
  insertFeedback,
  insertOpportunity,
  insertPlaybookWithSteps,
  searchOpportunitiesByEmbedding,
  updateOpportunityEmbedding,
  upsertProfile,
  ensureSkills,
  replaceOpportunitySkills,
  replaceUserSkills,
  replaceAffiliateLinks,
} from "./db";
import {
  FeedbackLog,
  FitReport,
  Opportunity,
  OpportunityDetail,
  OpportunityDetailCore,
  OpportunityInsert,
  OpportunityIdea,
  PlaybookInsert,
  PlaybookStepInsert,
  Profile,
  ProfileInput,
  RankedOpportunity,
} from "../types";
import { generateOpportunityIdeas, generatePlaybook, generateEmbeddingVector } from "./ai";
import { rankOpportunities, OpportunityRankingContext } from "./ranking";
import { generateUuid } from "./id";

export const initializeProfile = async (
  input: ProfileInput
): Promise<Profile> => {
  const profile = await upsertProfile(input);
  await syncProfileSkillGraph(profile.id, profile.skills);
  return profile;
};

const buildProfileEmbeddingInputs = (profile: Profile): string[] => {
  return [
    profile.name,
    profile.email,
    profile.skills.join(" "),
    profile.interests.join(" "),
  ].filter((value) => value && value.length > 0);
};

const buildOpportunityEmbeddingInputs = (
  opportunity: Opportunity,
  detail?: OpportunityDetailCore | null
): string[] => {
  const inputs = [
    opportunity.title,
    opportunity.description,
    opportunity.category,
    opportunity.difficulty,
    String(opportunity.estimatedCost ?? ""),
    String(opportunity.estimatedTimeHours ?? ""),
  ];

  if (detail) {
    inputs.push(detail.playbook.summary);
    inputs.push(...detail.steps.map((step) => step.content));
  }

  return inputs;
};

const buildIdeaEmbeddingInputs = (idea: OpportunityIdea): string[] => {
  return [
    idea.title,
    idea.description,
    idea.category ?? "",
    idea.difficulty,
    String(idea.estimatedCost ?? ""),
    String(idea.estimatedTimeHours ?? ""),
    ...idea.steps,
  ];
};

const DEFAULT_USER_SKILL_PROFICIENCY = 3;

const SKILL_STOP_WORDS = new Set([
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

interface AffiliateRule {
  source: string;
  slug: string;
  keywords: string[];
  commissionRate: number;
}

const AFFILIATE_RULES: AffiliateRule[] = [
  {
    source: "Software Stack",
    slug: "software-suite",
    keywords: ["software", "saas", "platform", "app"],
    commissionRate: 25,
  },
  {
    source: "Automation Toolbox",
    slug: "automation-tools",
    keywords: ["tool", "automation", "workflow", "system"],
    commissionRate: 18,
  },
  {
    source: "Training Accelerator",
    slug: "training-pack",
    keywords: ["training", "course", "academy", "bootcamp"],
    commissionRate: 15,
  },
  {
    source: "Service Partners",
    slug: "service-partners",
    keywords: ["service", "consulting", "agency", "concierge"],
    commissionRate: 12,
  },
];

const slugify = (value: string): string =>
  value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");

const buildAffiliateLinks = (
  opportunityId: string,
  context: { title: string; description: string; category: string; steps: string[] }
): Array<{ url: string; commissionRate: number; source: string }> => {
  const haystack = [context.title, context.description, context.category, ...context.steps]
    .join(" ")
    .toLowerCase();

  const matches = AFFILIATE_RULES.filter((rule) =>
    rule.keywords.some((keyword) => haystack.includes(keyword.toLowerCase()))
  );

  const uniqueSources = new Set<string>();
  const links: Array<{ url: string; commissionRate: number; source: string }> = [];

  matches.forEach((rule) => {
    if (uniqueSources.has(rule.source)) {
      return;
    }
    uniqueSources.add(rule.source);
    const opportunitySlug = slugify(context.title || rule.slug);
    links.push({
      url: `https://partners.opportunityos.ai/${rule.slug}?oid=${encodeURIComponent(
        opportunityId
      )}&offer=${encodeURIComponent(opportunitySlug)}`,
      commissionRate: Number.parseFloat(rule.commissionRate.toFixed(2)),
      source: rule.source,
    });
  });

  return links.slice(0, 4);
};

const syncOpportunityAffiliateLinks = async (
  opportunityId: string,
  context: { title: string; description: string; category: string; steps: string[] }
) => {
  try {
    const links = buildAffiliateLinks(opportunityId, context);
    await replaceAffiliateLinks(opportunityId, links);
  } catch (error) {
    console.warn(`[Affiliate] Failed to sync links for opportunity ${opportunityId}`, error);
  }
};

const normaliseSkillLabel = (value: string): string => value.trim().toLowerCase();

const tokenizeForSkills = (value: string): string[] => {
  return value
    .toLowerCase()
    .split(/[^a-z0-9+]+/)
    .map((token) => token.trim())
    .filter((token) => token.length > 2 && !SKILL_STOP_WORDS.has(token));
};

interface SkillExtractionSource {
  category?: string;
  description?: string;
  steps?: string[];
  fitReport?: FitReport;
}

const buildSkillWeights = (source: SkillExtractionSource): Array<{ name: string; weight: number }> => {
  const weights = new Map<string, number>();

  const bump = (label: string, value: number) => {
    const key = normaliseSkillLabel(label);
    if (!key || key.length === 0 || SKILL_STOP_WORDS.has(key)) {
      return;
    }
    weights.set(key, (weights.get(key) ?? 0) + value);
  };

  if (source.category) {
    bump(source.category, 6);
  }

  if (source.description) {
    tokenizeForSkills(source.description).forEach((token) => bump(token, 2));
  }

  if (source.steps) {
    source.steps.forEach((step) => {
      tokenizeForSkills(step).forEach((token) => bump(token, 3));
    });
  }

  if (source.fitReport) {
    source.fitReport.skillsMatched.forEach((skill) => bump(skill, 8));
    source.fitReport.missingSkills.forEach((skill) => bump(skill, 4));
  }

  return Array.from(weights.entries())
    .map(([name, weight]) => ({ name, weight }))
    .sort((a, b) => b.weight - a.weight);
};

const deriveOpportunitySkillPayload = (source: SkillExtractionSource): Array<{ name: string; importance: number }> => {
  const weighted = buildSkillWeights(source).slice(0, 12);
  if (weighted.length === 0) {
    return [];
  }

  const maxWeight = weighted.reduce((max, entry) => (entry.weight > max ? entry.weight : max), 1);

  return weighted.map((entry) => ({
    name: entry.name,
    importance: Math.max(1, Math.round((entry.weight / maxWeight) * 5)),
  }));
};

export const persistOpportunitySkillLinks = async (
  opportunityId: string,
  source: SkillExtractionSource
) => {
  try {
    const skillPayload = deriveOpportunitySkillPayload(source);
    if (skillPayload.length === 0) {
      await replaceOpportunitySkills(opportunityId, []);
      return;
    }

    const skills = await ensureSkills(skillPayload.map((entry) => entry.name));
    const skillLookup = new Map(skills.map((skill) => [skill.name, skill.id]));

    const entries = skillPayload
      .map((entry) => {
        const skillId = skillLookup.get(entry.name);
        if (!skillId) {
          return null;
        }
        return {
          skillId,
          importance: entry.importance,
        };
      })
      .filter((entry): entry is { skillId: string; importance: number } => entry !== null);

    await replaceOpportunitySkills(opportunityId, entries);
  } catch (error) {
    console.warn(`[OpportunityGraph] Failed to persist skills for opportunity ${opportunityId}`, error);
  }
};

export const syncProfileSkillGraph = async (profileId: string, skills: string[]) => {
  const normalised = Array.from(
    new Set(skills.map((skill) => normaliseSkillLabel(skill)).filter((skill) => skill.length > 0))
  );

  try {
    if (normalised.length === 0) {
      await replaceUserSkills(profileId, []);
      return;
    }

    const ensured = await ensureSkills(normalised);
    await replaceUserSkills(
      profileId,
      ensured.map((skill) => ({ skillId: skill.id, proficiency: DEFAULT_USER_SKILL_PROFICIENCY }))
    );
  } catch (error) {
    console.warn(`[OpportunityGraph] Failed to sync profile skills for ${profileId}`, error);
  }
};

const toRankingContext = (detail: OpportunityDetailCore): OpportunityRankingContext => ({
  opportunity: detail.opportunity,
  summary: detail.playbook.summary,
  steps: detail.steps.map((step) => step.content),
});

interface PreparedIdeaContext {
  idea: OpportunityIdea;
  opportunity: Opportunity;
  embedding: number[];
  rankingContext: OpportunityRankingContext;
}

const prepareIdeaForUser = async (idea: OpportunityIdea, userId: string): Promise<PreparedIdeaContext> => {
  const embedding = await generateEmbeddingVector(buildIdeaEmbeddingInputs(idea));

  const opportunity: Opportunity = {
    id: idea.id ?? generateUuid(),
    userId,
    title: idea.title,
    description: idea.description,
    category: idea.category ?? "General",
    difficulty: idea.difficulty,
    estimatedTimeHours: idea.estimatedTimeHours ?? 12,
    estimatedCost: idea.estimatedCost ?? 0,
    vectorEmbedding: embedding,
  };

  const playbookSummary = idea.description;

  return {
    idea: {
      ...idea,
      id: opportunity.id,
      category: opportunity.category,
      estimatedTimeHours: opportunity.estimatedTimeHours,
      estimatedCost: opportunity.estimatedCost ?? 0,
    },
    opportunity,
    embedding,
    rankingContext: {
      opportunity,
      summary: playbookSummary,
      steps: idea.steps,
    },
  };
};

const applySimilarityBoost = async (
  userId: string,
  profileEmbedding: number[],
  ranked: RankedOpportunity[]
): Promise<RankedOpportunity[]> => {
  if (ranked.length === 0) {
    return ranked;
  }

  try {
    const neighbours = await searchOpportunitiesByEmbedding({
      userId,
      embedding: profileEmbedding,
      limit: Math.max(10, ranked.length),
    });

    if (neighbours.length === 0) {
      return ranked;
    }

    const weight = new Map<string, number>();
    neighbours.forEach((opportunity, index) => {
      weight.set(opportunity.id, neighbours.length - index);
    });

    const boosted = ranked.map((entry) => {
      const bonusWeight = weight.get(entry.id) ?? 0;
      const bonus = bonusWeight > 0 ? Math.min(5, (bonusWeight / neighbours.length) * 10) : 0;
      const adjustedScore = Math.min(100, Math.round((entry.score + bonus) * 10) / 10);
      return {
        ...entry,
        score: adjustedScore,
      };
    });

    return boosted.sort((a, b) => b.score - a.score);
  } catch (error) {
    console.warn("[AI Ranking] Similarity boost skipped", error);
    return ranked;
  }
};

const ensureOpportunityDetailCore = async (
  opportunity: Opportunity
): Promise<OpportunityDetailCore> => {
  const existing = await getOpportunityDetailFromDb(opportunity.id);
  if (existing) {
    if (existing.steps.length === 0) {
      return createPlaybookForOpportunity(opportunity);
    }

    return {
      opportunity,
      playbook: existing.playbook,
      steps: existing.steps,
    };
  }

  return createPlaybookForOpportunity(opportunity);
};

const ensureOpportunityEmbedding = async (
  detail: OpportunityDetailCore
): Promise<OpportunityDetailCore> => {
  const hasVector = Array.isArray(detail.opportunity.vectorEmbedding) && detail.opportunity.vectorEmbedding.length > 0;
  if (hasVector) {
    return detail;
  }

  const embedding = await generateEmbeddingVector(
    buildOpportunityEmbeddingInputs(detail.opportunity, detail)
  );
  await updateOpportunityEmbedding(detail.opportunity.id, embedding);

  return {
    ...detail,
    opportunity: {
      ...detail.opportunity,
      vectorEmbedding: embedding,
    },
  };
};

const buildDefaultFitReport = (): FitReport => ({
  skillsMatched: [],
  missingSkills: [],
  interestAlignmentScore: 0.5,
});

const normalizeIdeas = (ideas: OpportunityIdea[]): OpportunityIdea[] =>
  ideas.map((idea, index) => {
    const defaultSteps = [
      "Define the outcome",
      "Design the workflow",
      "Ship and monitor",
      "Review results and iterate",
    ];

    const incomingSteps = idea.steps.length > 0 ? idea.steps : defaultSteps;
    const boundedSteps = incomingSteps.slice(0, 6);

    while (boundedSteps.length < 4) {
      boundedSteps.push(`Refine milestone ${boundedSteps.length + 1}`);
    }

    return {
      ...idea,
      id: idea.id ?? generateUuid(),
      category: idea.category ?? "General",
      estimatedTimeHours: idea.estimatedTimeHours ?? 12 + index * 4,
      estimatedCost: idea.estimatedCost ?? 250 * (index + 1),
      steps: boundedSteps,
    };
  });

export const getOpportunityFeed = async (
  userId: string
): Promise<RankedOpportunity[]> => {
  const profile = await getProfileById(userId);
  if (!profile) {
    throw new Error("Profile not found for opportunity feed");
  }

  const profileEmbedding = await generateEmbeddingVector(
    buildProfileEmbeddingInputs(profile)
  );

  const existing = await getOpportunitiesByUser(userId);

  if (existing.length === 0) {
    const ideas = normalizeIdeas(await generateOpportunityIdeas(profile));
    const prepared = await Promise.all(ideas.map((idea) => prepareIdeaForUser(idea, userId)));
    const contexts = prepared.map((entry) => entry.rankingContext);
    const ranked = rankOpportunities(profile, contexts, profileEmbedding);
    const rankedLookup = new Map(ranked.map((entry) => [entry.opportunity.id, entry]));

    const ordered = prepared.sort((a, b) => {
      const left = rankedLookup.get(a.opportunity.id)?.score ?? 0;
      const right = rankedLookup.get(b.opportunity.id)?.score ?? 0;
      return right - left;
    });

    const created: RankedOpportunity[] = [];

    for (const entry of ordered) {
      const ranking = rankedLookup.get(entry.opportunity.id);
      if (!ranking) {
        continue;
      }

      const opportunityPayload: OpportunityInsert = {
        id: entry.opportunity.id,
        userId,
        title: entry.opportunity.title,
        description: entry.opportunity.description,
        category: entry.opportunity.category,
        difficulty: entry.opportunity.difficulty,
        estimatedTimeHours: entry.opportunity.estimatedTimeHours,
        estimatedCost: entry.opportunity.estimatedCost ?? null,
        vectorEmbedding: entry.embedding,
      };

      const opportunityRecord = await insertOpportunity(opportunityPayload);

      const playbook: PlaybookInsert = {
        id: generateUuid(),
        opportunityId: opportunityRecord.id,
        title: `${opportunityRecord.title} Playbook`,
        summary: entry.idea.description,
      };

      const steps: PlaybookStepInsert[] = entry.idea.steps.map((content, index) => ({
        id: generateUuid(),
        playbookId: playbook.id,
        stepNumber: index + 1,
        content,
      }));

      await insertPlaybookWithSteps(playbook, steps);
      await persistOpportunitySkillLinks(opportunityRecord.id, {
        category: opportunityRecord.category,
        description: entry.idea.description,
        steps: entry.idea.steps,
        fitReport: ranking.fitReport,
      });
      await syncOpportunityAffiliateLinks(opportunityRecord.id, {
        title: opportunityRecord.title,
        description: entry.idea.description,
        category: opportunityRecord.category,
        steps: entry.idea.steps,
      });

      created.push({
        ...opportunityRecord,
        score: ranking.score,
        returnOnEffort: ranking.returnOnEffort,
        fitReport: ranking.fitReport,
      });
    }

    return applySimilarityBoost(userId, profileEmbedding, created);
  }

  const details = await Promise.all(
    existing.map(async (opportunity) => {
      const detail = await ensureOpportunityDetailCore(opportunity);
      return ensureOpportunityEmbedding(detail);
    })
  );

  const contexts = details.map(toRankingContext);
  const rankedResults = rankOpportunities(profile, contexts, profileEmbedding);

  const opportunityIndex = new Map(
    details.map((detail) => [detail.opportunity.id, detail.opportunity])
  );

  await Promise.all(
    rankedResults.map(async (result) => {
      const detail = details.find((candidate) => candidate.opportunity.id === result.opportunity.id);
      if (!detail) {
        return;
      }

      await persistOpportunitySkillLinks(result.opportunity.id, {
        category: detail.opportunity.category,
        description: detail.playbook.summary,
        steps: detail.steps.map((step) => step.content),
        fitReport: result.fitReport,
      });
      await syncOpportunityAffiliateLinks(result.opportunity.id, {
        title: detail.opportunity.title,
        description: detail.playbook.summary,
        category: detail.opportunity.category,
        steps: detail.steps.map((step) => step.content),
      });
    })
  );

  const ranked: RankedOpportunity[] = rankedResults.map((result) => {
    const source = opportunityIndex.get(result.opportunity.id) ?? result.opportunity;
    return {
      ...source,
      score: result.score,
      returnOnEffort: result.returnOnEffort,
      fitReport: result.fitReport,
    };
  });

  return applySimilarityBoost(userId, profileEmbedding, ranked);
};

export const getOpportunityDetail = async (
  opportunityId: string
): Promise<OpportunityDetail> => {
  const opportunity = await getOpportunityById(opportunityId);
  if (!opportunity) {
    throw new Error("Opportunity not found");
  }

  const core = await ensureOpportunityDetailCore(opportunity);
  const enriched = await ensureOpportunityEmbedding(core);

  const profile = await getProfileById(opportunity.userId);
  if (!profile) {
    return {
      ...enriched,
      score: 50,
      returnOnEffort: 50,
      fitReport: buildDefaultFitReport(),
    };
  }

  const profileEmbedding = await generateEmbeddingVector(
    buildProfileEmbeddingInputs(profile)
  );
  const [ranked] = rankOpportunities(
    profile,
    [toRankingContext(enriched)],
    profileEmbedding
  );

  if (!ranked) {
    return {
      ...enriched,
      score: 50,
      returnOnEffort: 50,
      fitReport: buildDefaultFitReport(),
    };
  }

  return {
    ...enriched,
    score: ranked.score,
    returnOnEffort: ranked.returnOnEffort,
    fitReport: ranked.fitReport,
  };
};

const createPlaybookForOpportunity = async (
  opportunity: Opportunity
): Promise<OpportunityDetailCore> => {
  const generated = await generatePlaybook(opportunity);

  const playbook: PlaybookInsert = {
    id: generateUuid(),
    opportunityId: opportunity.id,
    title: generated.title,
    summary: generated.summary,
  };

  const steps: PlaybookStepInsert[] = generated.steps.map((step, index) => ({
    id: generateUuid(),
    playbookId: playbook.id,
    stepNumber: index + 1,
    content: step,
  }));

  const { playbook: savedPlaybook, steps: savedSteps } =
    await insertPlaybookWithSteps(playbook, steps);

  return {
    opportunity,
    playbook: savedPlaybook,
    steps: savedSteps,
  };
};

export const submitFeedback = async (input: {
  opportunityId: string;
  rating: number;
  feedback: string;
}): Promise<FeedbackLog> => {
  if (input.rating < 1 || input.rating > 5) {
    throw new Error("rating must be between 1 and 5");
  }

  return insertFeedback({
    id: generateUuid(),
    opportunityId: input.opportunityId,
    rating: input.rating,
    feedback: input.feedback ?? "",
  });
};
