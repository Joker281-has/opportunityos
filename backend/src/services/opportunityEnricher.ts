import OpenAI from "openai";
import { generateEmbeddingVector } from "./ai";
import { generateUuid } from "./id";
import {
  Difficulty,
  EnrichedOpportunityInput,
  RawOpportunityInsight,
} from "../types";

const env = (globalThis as unknown as { process?: { env?: Record<string, string | undefined> } })
  ?.process?.env ?? {};

const ciFlag = (env.CI ?? "").toLowerCase();
const isCI = ciFlag === "true" || ciFlag === "1";

const isStubbedKey = (value: string | undefined): boolean => {
  if (!value) {
    return true;
  }
  const normalized = value.trim().toLowerCase();
  return (
    normalized.length === 0 ||
    normalized.startsWith("demo") ||
    normalized.startsWith("test") ||
    normalized.startsWith("fake") ||
    normalized.startsWith("stub") ||
    normalized.startsWith("local") ||
    normalized.includes("placeholder")
  );
};

const shouldUseRemoteProvider = (key: string | undefined): boolean => {
  if (isCI) {
    return false;
  }
  return !isStubbedKey(key);
};

const openAiKey = env.OPENAI_API_KEY;
const deepSeekKey = env.DEEPSEEK_API_KEY;
const deepSeekBaseUrl = env.DEEPSEEK_API_URL ?? "https://api.deepseek.com/v1";

const openAiModel = env.OPENAI_MARKET_MODEL ?? env.OPENAI_IDEA_MODEL ?? "gpt-4o-mini";
const deepSeekModel = env.DEEPSEEK_MARKET_MODEL ?? env.DEEPSEEK_IDEA_MODEL ?? "deepseek-chat";

const openaiClient = shouldUseRemoteProvider(openAiKey) && openAiKey
  ? new OpenAI({ apiKey: openAiKey })
  : null;

const deepSeekClient = shouldUseRemoteProvider(deepSeekKey) && deepSeekKey
  ? new OpenAI({ apiKey: deepSeekKey, baseURL: deepSeekBaseUrl })
  : null;

interface ParsedEnrichment {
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
}

const sanitize = (value: unknown): string => {
  if (typeof value === "string") {
    return value.trim();
  }
  return "";
};

const normalizeDifficulty = (value: unknown): Difficulty => {
  const normalized = sanitize(value).toLowerCase();
  if (normalized === "low" || normalized === "medium" || normalized === "high") {
    return normalized;
  }
  return "medium";
};

const normalizeNumber = (value: unknown, fallback: number, min = 0, max = Number.MAX_SAFE_INTEGER) => {
  if (typeof value === "number" && Number.isFinite(value)) {
    return Math.min(Math.max(value, min), max);
  }
  if (typeof value === "string") {
    const parsed = Number.parseFloat(value);
    if (Number.isFinite(parsed)) {
      return Math.min(Math.max(parsed, min), max);
    }
  }
  return fallback;
};

const normalizeArray = (value: unknown): string[] => {
  if (Array.isArray(value)) {
    return value
      .map((item) => sanitize(item))
      .filter((item) => item.length > 0);
  }
  if (typeof value === "string") {
    return value
      .split(/[,\n]+/)
      .map((item) => sanitize(item))
      .filter((item) => item.length > 0);
  }
  return [];
};

const parseEnrichmentPayload = (payload: unknown, fallback: RawOpportunityInsight): ParsedEnrichment => {
  if (!payload || typeof payload !== "object") {
    return buildDeterministicEnrichment(fallback);
  }
  const record = payload as Record<string, unknown>;
  const title = sanitize(record.title) || fallback.title;
  const description = sanitize(record.description) || fallback.description;
  const category = sanitize(record.category) || (fallback.tags[0] ?? "Emerging Trend");
  const difficulty = normalizeDifficulty(record.difficulty);
  const estimatedTimeHours = Math.round(normalizeNumber(record.estimated_time_hours ?? record.estimatedTimeHours, 12, 1, 160));
  const estimatedCost = Math.round(normalizeNumber(record.estimated_cost ?? record.estimatedCost, 250, 0, 100000));
  const steps = normalizeArray(record.steps).slice(0, 6);
  if (steps.length === 0) {
    steps.push(
      "Frame the opportunity thesis",
      "Prototype a fast validation loop",
      "Instrument results and iterate"
    );
  }
  const summary = sanitize(record.summary) || `Condense the signal from ${fallback.source} into an actionable play.`;
  const skills = normalizeArray(record.skills);
  const tags = Array.from(new Set([...fallback.tags, ...normalizeArray(record.tags)])).slice(0, 8);
  const roiScore = Math.min(100, Math.max(20, Math.round(normalizeNumber(record.roi_score ?? record.roiScore, fallback.popularity * 0.6 + 40, 10, 100))));

  return {
    title,
    description,
    category,
    difficulty,
    estimatedTimeHours,
    estimatedCost,
    steps,
    summary,
    skills,
    tags,
    roiScore,
  };
};

const buildDeterministicEnrichment = (insight: RawOpportunityInsight): ParsedEnrichment => {
  const baseDifficulty: Difficulty = insight.popularity > 80 ? "medium" : insight.popularity > 120 ? "high" : "low";
  const estimatedTimeHours = Math.min(80, Math.max(6, Math.round(12 + insight.popularity / 5)));
  const estimatedCost = Math.min(10000, Math.max(100, Math.round(200 + insight.popularity * 3)));
  const tags = insight.tags.length > 0 ? insight.tags.slice(0, 8) : ["Emerging" ];
  const steps = [
    `Analyze why "${insight.title}" is resonating on ${insight.source}.`,
    "Translate the signal into a differentiated offer or workflow.",
    "Prototype, launch, and measure traction with feedback loops.",
  ];

  const summary = `${insight.source} trend converted into an actionable opportunity with ${tags.join(", ")}.`;
  const skills = tags.map((tag) => tag.replace(/[^a-zA-Z0-9+]+/g, " ").trim()).filter((tag) => tag.length > 0);

  return {
    title: insight.title,
    description: insight.description,
    category: tags[0] ?? "Market Signal",
    difficulty: baseDifficulty,
    estimatedTimeHours,
    estimatedCost,
    steps,
    summary,
    skills,
    tags,
    roiScore: Math.min(100, Math.max(35, Math.round(50 + insight.popularity / 2))),
  };
};

const safeJsonParse = (value: string): unknown => {
  try {
    return JSON.parse(value);
  } catch (error) {
    console.error("[MarketEnricher] JSON parse failure", error);
    return null;
  }
};

const attemptOpenAIEnrichment = async (insight: RawOpportunityInsight): Promise<ParsedEnrichment | null> => {
  if (!openaiClient) {
    return null;
  }
  try {
    const completion = await openaiClient.chat.completions.create({
      model: openAiModel,
      temperature: 0.35,
      messages: [
        {
          role: "system",
          content:
            "You are Market Intelligence OS. Convert raw market signals into actionable opportunities. Respond ONLY with JSON matching {title, description, category, difficulty, estimated_time_hours, estimated_cost, steps, summary, skills, tags, roi_score}.",
        },
        {
          role: "user",
          content: JSON.stringify(insight),
        },
      ],
      response_format: { type: "json_object" },
    });

    const content = completion.choices[0]?.message?.content;
    if (!content) {
      throw new Error("OpenAI returned empty content");
    }

    const parsed = parseEnrichmentPayload(safeJsonParse(content), insight);
    console.info("[MarketEnricher] OpenAI enrichment succeeded", {
      source: insight.source,
      title: insight.title,
    });
    return parsed;
  } catch (error) {
    console.error("[MarketEnricher] OpenAI enrichment failed", error);
    return null;
  }
};

const attemptDeepSeekEnrichment = async (insight: RawOpportunityInsight): Promise<ParsedEnrichment | null> => {
  if (!deepSeekClient) {
    return null;
  }
  try {
    const completion = await deepSeekClient.chat.completions.create({
      model: deepSeekModel,
      temperature: 0.35,
      messages: [
        {
          role: "system",
          content:
            "You are Market Intelligence OS. Convert raw market signals into actionable opportunities. Respond ONLY with JSON matching {title, description, category, difficulty, estimated_time_hours, estimated_cost, steps, summary, skills, tags, roi_score}.",
        },
        {
          role: "user",
          content: JSON.stringify(insight),
        },
      ],
      response_format: { type: "json_object" },
    });

    const content = completion.choices[0]?.message?.content;
    if (!content) {
      throw new Error("DeepSeek returned empty content");
    }

    const parsed = parseEnrichmentPayload(safeJsonParse(content), insight);
    console.info("[MarketEnricher] DeepSeek enrichment succeeded", {
      source: insight.source,
      title: insight.title,
    });
    return parsed;
  } catch (error) {
    console.error("[MarketEnricher] DeepSeek enrichment failed", error);
    return null;
  }
};

export const enrichOpportunityInsight = async (
  insight: RawOpportunityInsight
): Promise<EnrichedOpportunityInput> => {
  const providers = [attemptOpenAIEnrichment, attemptDeepSeekEnrichment];
  for (const provider of providers) {
    const enriched = await provider(insight);
    if (enriched) {
      return finalizeEnrichment(insight, enriched);
    }
  }

  const deterministic = buildDeterministicEnrichment(insight);
  console.warn("[MarketEnricher] Falling back to deterministic enrichment", {
    source: insight.source,
    title: insight.title,
  });
  return finalizeEnrichment(insight, deterministic);
};

const finalizeEnrichment = async (
  insight: RawOpportunityInsight,
  enrichment: ParsedEnrichment
): Promise<EnrichedOpportunityInput> => {
  const steps = enrichment.steps.slice(0, 6);
  if (steps.length === 0) {
    steps.push(
      "Break down the signal into tasks",
      "Validate the opportunity with target users",
      "Launch a pilot and iterate"
    );
  }

  const inputs: string[] = [
    enrichment.title,
    enrichment.description,
    enrichment.summary,
    ...steps,
    insight.source,
    ...insight.tags,
    ...enrichment.skills,
  ];

  const embedding = await generateEmbeddingVector(inputs);

  return {
    title: enrichment.title,
    description: enrichment.description,
    category: enrichment.category,
    difficulty: enrichment.difficulty,
    estimatedTimeHours: enrichment.estimatedTimeHours,
    estimatedCost: enrichment.estimatedCost,
    steps,
    summary: enrichment.summary,
    skills: enrichment.skills.length > 0 ? enrichment.skills : enrichment.tags,
    tags: enrichment.tags,
    roiScore: enrichment.roiScore,
    embedding,
    source: insight.source,
    popularity: insight.popularity,
  };
};