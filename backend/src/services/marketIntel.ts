import * as cheerio from "cheerio";
import {
  Difficulty,
  EnrichedOpportunityInput,
  MarketInsightMeta,
  Opportunity,
  OpportunityInsert,
  PlaybookInsert,
  PlaybookStepInsert,
  Profile,
  RawOpportunityInsight,
} from "../types";
import {
  ensureSkills,
  getMarketInsightMetaSince,
  getRecentMarketOpportunities,
  insertMarketIntelLog,
  insertOpportunity,
  insertPlaybookWithSteps,
  replaceOpportunitySkills,
  upsertMarketInsightMeta,
  upsertProfile,
  searchOpportunitiesByEmbedding,
} from "./db";
import { generateEmbeddingVector } from "./ai";
import { generateUuid } from "./id";
import { enrichOpportunityInsight } from "./opportunityEnricher";
import { listCommunityOpportunities } from "./marketplace";

const env = (globalThis as unknown as { process?: { env?: Record<string, string | undefined> } })
  ?.process?.env ?? {};

export interface MarketSource {
  name: string;
  fetchRaw(): Promise<RawOpportunityInsight[]>;
}

const MARKET_INTEL_USER_ID = env.MARKET_INTEL_USER_ID ?? "99999999-9999-4999-8999-999999999999";
const MARKET_INTEL_EMAIL = env.MARKET_INTEL_EMAIL ?? "market-intel@opportunityos.ai";
const MARKET_INTEL_NAME = env.MARKET_INTEL_NAME ?? "OpportunityOS Market Intel";
const INTERNAL_RECURSIVE_SOURCE = "internal-recursive";
const MAX_RECURSIVE_GENERATIONS_PER_RUN = 3;

let recursiveGenerationDay = "";
let recursiveGenerationCount = 0;
const recursiveLineage = new Map<string, { derived: Set<string>; lastGenerated: string }>();

const MAX_ITEMS_PER_SOURCE = 12;
const SIMILARITY_THRESHOLD = 0.92;

const resetRecursiveWindow = () => {
  const today = new Date().toISOString().slice(0, 10);
  if (recursiveGenerationDay !== today) {
    recursiveGenerationDay = today;
    recursiveGenerationCount = 0;
  }
};

const coerceDifficultyFromCommunity = (value: number | null | undefined): Difficulty => {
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

const fingerprintTitle = (title: string): string => title.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

const cosineSimilarity = (a: number[], b: number[]): number => {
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

const asInsight = (payload: Partial<RawOpportunityInsight> & { title: string }): RawOpportunityInsight => {
  return {
    title: payload.title.trim(),
    description: payload.description?.trim() ?? payload.title.trim(),
    tags: Array.from(new Set((payload.tags ?? []).map((tag) => tag.trim()).filter((tag) => tag.length > 0))),
    source: payload.source ?? "Unknown",
    popularity: Math.max(0, payload.popularity ?? 0),
  };
};

class YouTubeTrendingSource implements MarketSource {
  name = "YouTube";

  async fetchRaw(): Promise<RawOpportunityInsight[]> {
    try {
      const response = await fetch("https://www.youtube.com/feed/trending", {
        headers: {
          "User-Agent": "OpportunityOS/1.0",
        },
      });
      if (!response.ok) {
        throw new Error(`YouTube trending request failed: ${response.status}`);
      }
      const html = await response.text();
      const $ = cheerio.load(html);
      const insights: RawOpportunityInsight[] = [];
      $("a#video-title").each((index: number, element: cheerio.Element) => {
        if (insights.length >= MAX_ITEMS_PER_SOURCE) {
          return false;
        }
        const title = $(element).text().trim();
        if (!title) {
          return true;
        }
        const container = $(element).closest("ytd-video-renderer, ytd-grid-video-renderer");
        const description = container.find("yt-formatted-string#description-text").text().trim();
        const tags = container
          .find("a.yt-simple-endpoint.style-scope.yt-formatted-string")
          .map((_i: number, anchor: cheerio.Element) => $(anchor).text().trim())
          .get()
          .filter((tag: string) => tag.length > 0);
        const popularity = Number.parseInt(container.find("span#vote-count-middle").text().replace(/[^0-9]/g, ""), 10);
        insights.push(
          asInsight({
            title,
            description: description || title,
            tags,
            source: this.name,
            popularity: Number.isFinite(popularity) ? popularity : 70,
          })
        );
        return true;
      });
      return insights;
    } catch (error) {
      console.warn("[MarketIntel] Failed to fetch YouTube trending", error);
      return [];
    }
  }
}

class RedditTrendingSource implements MarketSource {
  name = "Reddit";

  async fetchRaw(): Promise<RawOpportunityInsight[]> {
    try {
      const response = await fetch("https://www.reddit.com/r/all/top.json?t=day&limit=25", {
        headers: {
          "User-Agent": "OpportunityOS/1.0",
        },
      });
      if (!response.ok) {
        throw new Error(`Reddit trending request failed: ${response.status}`);
      }
      const payload = (await response.json()) as any;
      const posts: any[] = payload?.data?.children ?? [];
      return posts
        .map((item) => item?.data)
        .filter((post) => Boolean(post?.title))
        .slice(0, MAX_ITEMS_PER_SOURCE)
        .map((post) =>
          asInsight({
            title: String(post.title),
            description: String(post.selftext ?? post.title ?? ""),
            tags: [String(post.subreddit_name_prefixed ?? post.subreddit ?? "reddit")],
            source: this.name,
            popularity: Number(post.ups ?? 0),
          })
        );
    } catch (error) {
      console.warn("[MarketIntel] Failed to fetch Reddit trending", error);
      return [];
    }
  }
}

class GitHubTrendingSource implements MarketSource {
  name = "GitHub";

  async fetchRaw(): Promise<RawOpportunityInsight[]> {
    try {
      const response = await fetch("https://github.com/trending", {
        headers: {
          "User-Agent": "OpportunityOS/1.0",
        },
      });
      if (!response.ok) {
        throw new Error(`GitHub trending request failed: ${response.status}`);
      }
      const html = await response.text();
      const $ = cheerio.load(html);
      const insights: RawOpportunityInsight[] = [];
      $("article.Box-row").each((index: number, element: cheerio.Element) => {
        if (insights.length >= MAX_ITEMS_PER_SOURCE) {
          return false;
        }
        const repoTitle = $(element).find("h2 a").text().replace(/\s+/g, "").trim();
        if (!repoTitle) {
          return true;
        }
        const description = $(element).find("p").text().trim();
        const language = $(element).find('[itemprop="programmingLanguage"]').text().trim();
        const topics = $(element)
          .find("a.topic-tag")
          .map((_i: number, anchor: cheerio.Element) => $(anchor).text().trim())
          .get();
        const stars = Number.parseInt($(element).find("span.d-inline-block.float-sm-right").text().replace(/[^0-9]/g, ""), 10);
        insights.push(
          asInsight({
            title: repoTitle,
            description: description || repoTitle,
            tags: [language, ...topics].filter(Boolean),
            source: this.name,
            popularity: Number.isFinite(stars) ? stars : 65,
          })
        );
        return true;
      });
      return insights;
    } catch (error) {
      console.warn("[MarketIntel] Failed to fetch GitHub trending", error);
      return [];
    }
  }
}

const sources: MarketSource[] = [
  new YouTubeTrendingSource(),
  new RedditTrendingSource(),
  new GitHubTrendingSource(),
];

const ensureMarketIntelProfile = async (): Promise<Profile> => {
  return upsertProfile({
    id: MARKET_INTEL_USER_ID,
    email: MARKET_INTEL_EMAIL,
    name: MARKET_INTEL_NAME,
    skills: [],
    interests: [],
  });
};

export const isDuplicateOrTooSimilar = async (embedding: number[], title: string): Promise<boolean> => {
  if (!embedding || embedding.length === 0) {
    return false;
  }

  const normalizedTitle = fingerprintTitle(title);

  try {
    const candidates = await searchOpportunitiesByEmbedding({ embedding, limit: 8 });
    if (candidates.some((opportunity) => fingerprintTitle(opportunity.title) === normalizedTitle)) {
      return true;
    }

    for (const candidate of candidates) {
      if (!candidate.vectorEmbedding || candidate.vectorEmbedding.length === 0) {
        continue;
      }
      const similarity = cosineSimilarity(embedding, candidate.vectorEmbedding);
      if (similarity >= SIMILARITY_THRESHOLD) {
        return true;
      }
    }
  } catch (error) {
    console.warn("[MarketIntel] Similarity search failed, falling back to title check", error);
  }

  const recent = await getRecentMarketOpportunities(50);
  return recent.some((entry) => fingerprintTitle(entry.opportunity.title) === normalizedTitle);
};

const persistOpportunitySkills = async (opportunityId: string, skills: string[]) => {
  if (skills.length === 0) {
    await replaceOpportunitySkills(opportunityId, []);
    return;
  }

  const normalized = Array.from(new Set(skills.map((skill) => skill.trim().toLowerCase()).filter((skill) => skill.length > 0)));
  if (normalized.length === 0) {
    await replaceOpportunitySkills(opportunityId, []);
    return;
  }

  const ensured = await ensureSkills(normalized);
  const entries = ensured.map((skill, index) => ({
    skillId: skill.id,
    importance: Math.max(1, Math.min(5, 5 - index)),
  }));
  await replaceOpportunitySkills(opportunityId, entries);
};

const createOpportunityFromEnrichment = async (
  profileId: string,
  enrichment: EnrichedOpportunityInput
): Promise<Opportunity> => {
  const opportunityId = generateUuid();
  const opportunityPayload: OpportunityInsert = {
    id: opportunityId,
    userId: profileId,
    title: enrichment.title,
    description: enrichment.description,
    category: enrichment.category,
    difficulty: enrichment.difficulty,
    estimatedTimeHours: enrichment.estimatedTimeHours,
    estimatedCost: enrichment.estimatedCost,
    vectorEmbedding: enrichment.embedding,
  };

  const opportunity = await insertOpportunity(opportunityPayload);

  const playbook: PlaybookInsert = {
    id: generateUuid(),
    opportunityId,
    title: `${enrichment.title} Market Activation`,
    summary: enrichment.summary,
  };

  const steps: PlaybookStepInsert[] = enrichment.steps.map((content, index) => ({
    id: generateUuid(),
    playbookId: playbook.id,
    stepNumber: index + 1,
    content,
  }));

  await insertPlaybookWithSteps(playbook, steps);
  await persistOpportunitySkills(opportunityId, enrichment.skills);
  await upsertMarketInsightMeta({
    opportunityId,
    source: enrichment.source,
    tags: enrichment.tags,
    popularity: enrichment.popularity,
    roiScore: enrichment.roiScore,
  });

  return opportunity;
};

export const ingestNewOpportunities = async (): Promise<number> => {
  const profile = await ensureMarketIntelProfile();
  let createdTotal = 0;

  for (const source of sources) {
    let created = 0;
    let duplicates = 0;
    let rawInsights: RawOpportunityInsight[] = [];

    try {
      rawInsights = await source.fetchRaw();
    } catch (error) {
      console.error(`[MarketIntel] Failed to fetch from ${source.name}`, error);
      await insertMarketIntelLog({ source: source.name, created: 0, duplicates: 0 });
      continue;
    }

    const seen = new Set<string>();

    for (const insight of rawInsights) {
      const normalizedTitle = fingerprintTitle(insight.title);
      if (seen.has(normalizedTitle)) {
        duplicates += 1;
        continue;
      }

      seen.add(normalizedTitle);

      try {
        const enrichment = await enrichOpportunityInsight(insight);
        if (await isDuplicateOrTooSimilar(enrichment.embedding, enrichment.title)) {
          duplicates += 1;
          continue;
        }

        await createOpportunityFromEnrichment(profile.id, enrichment);
        created += 1;
      } catch (error) {
        console.error(`[MarketIntel] Failed to ingest ${insight.title}`, error);
      }
    }

    await insertMarketIntelLog({ source: source.name, created, duplicates });
    createdTotal += created;
  }

  console.info("[MarketIntel] Ingestion complete", { created: createdTotal });
  return createdTotal;
};

export const ingestSelfGeneratedOpportunities = async (): Promise<{ created: number; skipped: number }> => {
  resetRecursiveWindow();

  const profile = await ensureMarketIntelProfile();
  const candidates = await listCommunityOpportunities({ filter: "top-rated" });
  const seeds = candidates
    .filter((entry) => entry.opportunity.userId !== MARKET_INTEL_USER_ID)
    .slice(0, 6);

  let created = 0;
  let skipped = 0;

  for (const listing of seeds) {
    if (recursiveGenerationCount >= MAX_RECURSIVE_GENERATIONS_PER_RUN) {
      break;
    }

    const baseOpportunity = listing.opportunity;
    const lineage = recursiveLineage.get(baseOpportunity.id) ?? {
      derived: new Set<string>(),
      lastGenerated: recursiveGenerationDay,
    };
    if (lineage.lastGenerated !== recursiveGenerationDay) {
      lineage.derived.clear();
      lineage.lastGenerated = recursiveGenerationDay;
    }

    if (lineage.derived.size >= 2) {
      skipped += 1;
      recursiveLineage.set(baseOpportunity.id, lineage);
      continue;
    }

    const stepGroups = chunk(baseOpportunity.steps, 3);
    const focusSteps = stepGroups[lineage.derived.size] ?? baseOpportunity.steps.slice(0, 3);
    const focusHeadline = focusSteps[0]?.split(" ")[0] ?? "Momentum";

    const derivedTitle = `AI Discovered: ${baseOpportunity.title} · ${focusHeadline}`;
    const derivedDescription = `[${INTERNAL_RECURSIVE_SOURCE}] OpportunityOS identified a derivative execution lane from "${baseOpportunity.title}" focused on ${focusSteps.join(", ")}.`;
    const derivedSteps = [
      `Anchor ${focusSteps[0] ?? "core insight"} with a measurable outcome window.`,
      ...focusSteps.slice(1).map((step, index) => `Stretch thread ${index + 1}: ${step}`),
      "Synthesize findings and feed the insights back into the marketplace backlog.",
    ].slice(0, 6);

    const estimatedTimeHours = Math.max(6, Math.round(derivedSteps.length * 4.5));
    const estimatedCost = Math.max(0, Math.round(((baseOpportunity.roi ?? 1.5) + lineage.derived.size) * 120));

    const embeddingInputs = [derivedTitle, derivedDescription, ...derivedSteps];
    const embedding = await generateEmbeddingVector(embeddingInputs);

    if (await isDuplicateOrTooSimilar(embedding, derivedTitle)) {
      skipped += 1;
      continue;
    }

    const enrichment: EnrichedOpportunityInput = {
      title: derivedTitle,
      description: derivedDescription,
      category: "AI Discovered",
      difficulty: coerceDifficultyFromCommunity(baseOpportunity.difficulty),
      estimatedTimeHours,
      estimatedCost,
      steps: derivedSteps,
      summary: `Autonomous recursive expansion derived from ${baseOpportunity.title}.`,
      skills: baseOpportunity.skills.slice(0, 6),
      tags: Array.from(
        new Set(
          [
            ...baseOpportunity.skills.slice(0, 4).map((skill: string) => skill.toLowerCase()),
            focusHeadline.toLowerCase(),
          ]
        )
      ).slice(0, 6),
      roiScore: Math.min(5, Number.parseFloat(((baseOpportunity.roi ?? 2) + 0.4).toFixed(2))),
      embedding,
      source: INTERNAL_RECURSIVE_SOURCE,
      popularity: Math.max(60, Math.round((baseOpportunity.reviewCount ?? 2) * 10 + (baseOpportunity.roi ?? 0) * 12)),
    } satisfies EnrichedOpportunityInput;

    const createdOpportunity = await createOpportunityFromEnrichment(profile.id, enrichment);

    lineage.derived.add(createdOpportunity.id);
    recursiveLineage.set(baseOpportunity.id, lineage);
    recursiveGenerationCount += 1;
    created += 1;
  }

  return { created, skipped };
};

export const getRecursiveExpansionStats = () => ({
  dailyCap: MAX_RECURSIVE_GENERATIONS_PER_RUN,
  generatedToday: recursiveGenerationCount,
  trackedSeeds: recursiveLineage.size,
  window: recursiveGenerationDay || new Date().toISOString().slice(0, 10),
});

export const getMarketPulseSummary = async (): Promise<{
  recent: Array<{ opportunity: Opportunity; meta: MarketInsightMeta | null }>;
  last24hCount: number;
  tagCounts: Record<string, number>;
  sourceCounts: Record<string, number>;
}> => {
  const recent = await getRecentMarketOpportunities(100);
  const since = new Date(Date.now() - 24 * 60 * 60 * 1000);
  const lastMeta = await getMarketInsightMetaSince(since);

  const last24hCount = lastMeta.length;
  const tagCounts: Record<string, number> = {};
  const sourceCounts: Record<string, number> = {};

  lastMeta.forEach((meta) => {
    sourceCounts[meta.source] = (sourceCounts[meta.source] ?? 0) + 1;
    meta.tags.forEach((tag) => {
      const normalized = tag.toLowerCase();
      tagCounts[normalized] = (tagCounts[normalized] ?? 0) + 1;
    });
  });

  return {
    recent,
    last24hCount,
    tagCounts,
    sourceCounts,
  };
};

export { RawOpportunityInsight };
