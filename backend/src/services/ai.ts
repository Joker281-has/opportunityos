import OpenAI from "openai";
import { generateUuid } from "./id";
import { Opportunity, OpportunityIdea, Profile, RoutedOpportunityIdeaPayload } from "../types";

type JsonRecord = Record<string, unknown>;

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

const openAiModelIdeas = env.OPENAI_IDEA_MODEL ?? "gpt-4o-mini";
const openAiPlaybookModel = env.OPENAI_PLAYBOOK_MODEL ?? "gpt-4o-mini";
const openAiEmbeddingModel = env.OPENAI_EMBEDDING_MODEL ?? "text-embedding-3-small";

const openaiClient = shouldUseRemoteProvider(openAiKey) && openAiKey
  ? new OpenAI({ apiKey: openAiKey })
  : null;

const deepSeekClient = shouldUseRemoteProvider(deepSeekKey) && deepSeekKey
  ? new OpenAI({ apiKey: deepSeekKey, baseURL: deepSeekBaseUrl })
  : null;

const hashStrings = (values: string[]): string => {
  const input = values.join("|");
  let hash = 0;
  for (let index = 0; index < input.length; index += 1) {
    hash = (hash << 5) - hash + input.charCodeAt(index);
    hash |= 0;
  }

  return Math.abs(hash).toString(16).padStart(8, "0");
};

const deterministicIdeas = (profile: Profile): RoutedOpportunityIdeaPayload[] => {
  const seed = hashStrings([
    profile.id,
    profile.email,
    profile.skills.join(","),
    profile.interests.join(","),
  ]);

  const buckets = ["Skill", "Interest", "Hybrid"];

  return buckets.map((bucket, index) => {
    const skill = profile.skills[index % Math.max(profile.skills.length, 1)] ?? "General Operations";
    const interest =
      profile.interests[index % Math.max(profile.interests.length, 1)] ?? "Innovation";

    const title = `${bucket} Opportunity: ${skill} x ${interest}`;

    const difficulties: OpportunityIdea["difficulty"][] = ["low", "medium", "high"];

    const estimatedHours = 8 + index * 6;
    const estimatedCost = 100 * (index + 1);

    return {
      id: `${seed.slice(0, 8)}-${index}`,
      title,
      description: `Launch a ${bucket.toLowerCase()} initiative combining ${skill} and ${interest}. Focus on measured, achievable outcomes tailored to the user's profile.`,
      category: bucket,
      difficulty: difficulties[index % difficulties.length],
      estimated_time_hours: estimatedHours,
      estimated_cost: estimatedCost,
      steps: [
        `Assess current capabilities related to ${skill} and ${interest}.`,
        `Design a proof-of-concept blending both domains with measurable deliverables.`,
        `Execute the opportunity and capture feedback for iteration.`,
        `Synthesize learnings and formalize next steps for scale.`,
      ],
    };
  });
};

const sanitizeText = (value: unknown): string => {
  if (typeof value === "string") {
    return value.trim();
  }
  return "";
};

const coerceDifficulty = (value: unknown): OpportunityIdea["difficulty"] => {
  const normalized = sanitizeText(value).toLowerCase();
  if (normalized === "low" || normalized === "medium" || normalized === "high") {
    return normalized;
  }
  return "medium";
};

const coerceNumber = (value: unknown, fallback: number): number => {
  if (typeof value === "number" && Number.isFinite(value)) {
    return value;
  }

  if (typeof value === "string") {
    const parsed = Number.parseFloat(value);
    if (Number.isFinite(parsed)) {
      return parsed;
    }
  }

  return fallback;
};

const ensureIdeaId = (value: unknown): string => {
  const normalized = sanitizeText(value);
  if (normalized.length > 0) {
    return normalized;
  }

  return generateUuid();
};

const normalizeSteps = (input: unknown): string[] => {
  if (!input) {
    return [];
  }

  if (Array.isArray(input)) {
    return input
      .map((step) => sanitizeText(step))
      .filter((step) => step.length > 0)
      .slice(0, 8);
  }

  if (typeof input === "string") {
    return input
      .split(/[\r\n]+/)
      .map((segment) => sanitizeText(segment))
      .filter((segment) => segment.length > 0)
      .slice(0, 8);
  }

  return [];
};

const parseIdeaPayload = (payload: unknown): RoutedOpportunityIdeaPayload[] | null => {
  const extractArray = (candidate: unknown): unknown[] | null => {
    if (Array.isArray(candidate)) {
      return candidate;
    }
    if (candidate && typeof candidate === "object") {
      const record = candidate as JsonRecord;
      if (Array.isArray(record.ideas)) {
        return record.ideas as unknown[];
      }
      if (Array.isArray(record.data)) {
        return record.data as unknown[];
      }
    }
    return null;
  };

  const candidate = extractArray(payload);
  if (!candidate) {
    return null;
  }

  const normalized: RoutedOpportunityIdeaPayload[] = [];

  candidate.every((item, index) => {
    if (!item || typeof item !== "object") {
      return true;
    }

    const record = item as JsonRecord;
    const title = sanitizeText(record.title);
    const description = sanitizeText(record.description);

    if (title.length === 0 || description.length === 0) {
      return true;
    }

    const category = sanitizeText(record.category) || "General";
    const steps = normalizeSteps(record.steps ?? record.playbook_steps ?? record.actions);

    if (steps.length === 0) {
      steps.push(
        "Define the execution plan",
        "Orchestrate the core workflow",
        "Capture insights and iterate"
      );
    }

    const estimatedTimeHours = Math.max(
      1,
      Math.round(
        coerceNumber(
          record.estimated_time_hours ?? record.estimatedTimeHours ?? record.duration_hours,
          12
        )
      )
    );

    const estimatedCost = Math.max(
      0,
      Math.round(coerceNumber(record.estimated_cost ?? record.estimatedCost ?? record.cost, 250))
    );

    const idea: RoutedOpportunityIdeaPayload = {
      id: ensureIdeaId(record.id ?? record.identifier ?? record.slug ?? record.uuid),
      title: title || `Opportunity ${index + 1}`,
      description: description || "Auto-generated opportunity description.",
      category,
      difficulty: coerceDifficulty(record.difficulty),
      estimated_time_hours: estimatedTimeHours,
      estimated_cost: estimatedCost,
      steps,
    };

    normalized.push(idea);
    return normalized.length < 5;
  });

  return normalized.length > 0 ? normalized.slice(0, 5) : null;
};

const safeJsonParse = (raw: string): unknown => {
  try {
    return JSON.parse(raw);
  } catch (error) {
    console.error("AI JSON parse failure", error);
    return null;
  }
};

const attemptOpenAIIdeaGeneration = async (
  profile: Profile
): Promise<RoutedOpportunityIdeaPayload[] | null> => {
  if (!openaiClient) {
    return null;
  }

  try {
    const completion = await openaiClient.chat.completions.create({
      model: openAiModelIdeas,
      temperature: 0.35,
      messages: [
        {
          role: "system",
          content:
            "You are OpportunityOS, generating concise economic opportunities as strict JSON. Respond with {\"ideas\":[...]}.",
        },
        {
          role: "user",
          content: `Profile: ${JSON.stringify({
            email: profile.email,
            name: profile.name,
            skills: profile.skills,
            interests: profile.interests,
          })}`,
        },
      ],
      response_format: { type: "json_object" },
    });

    const content = completion.choices[0]?.message?.content;
    if (!content) {
      throw new Error("OpenAI returned empty content");
    }

    const parsed = parseIdeaPayload(safeJsonParse(content));
    if (!parsed) {
      throw new Error("OpenAI payload malformed");
    }

    return parsed;
  } catch (error) {
    console.error("OpenAI idea generation failed", error);
    return null;
  }
};

const attemptDeepSeekIdeaGeneration = async (
  profile: Profile
): Promise<RoutedOpportunityIdeaPayload[] | null> => {
  if (!deepSeekClient) {
    return null;
  }

  try {
    const completion = await deepSeekClient.chat.completions.create({
      model: env.DEEPSEEK_IDEA_MODEL ?? "deepseek-chat",
      temperature: 0.35,
      messages: [
        {
          role: "system",
          content:
            "You are OpportunityOS, generating concise economic opportunities as strict JSON. Respond with {\"ideas\":[...]}.",
        },
        {
          role: "user",
          content: `Profile: ${JSON.stringify({
            email: profile.email,
            name: profile.name,
            skills: profile.skills,
            interests: profile.interests,
          })}`,
        },
      ],
      response_format: { type: "json_object" },
    });

    const content = completion.choices[0]?.message?.content;
    if (!content) {
      throw new Error("DeepSeek returned empty content");
    }

    const parsed = parseIdeaPayload(safeJsonParse(content));
    if (!parsed) {
      throw new Error("DeepSeek payload malformed");
    }

    return parsed;
  } catch (error) {
    console.error("DeepSeek idea generation failed", error);
    return null;
  }
};

type IdeaProviderName = "openai" | "deepseek" | "fallback";

const ideaProviders: Array<{
  name: IdeaProviderName;
  handler: (profile: Profile) => Promise<RoutedOpportunityIdeaPayload[] | null>;
}> = [
  { name: "openai", handler: attemptOpenAIIdeaGeneration },
  { name: "deepseek", handler: attemptDeepSeekIdeaGeneration },
];

const routeOpportunityIdeas = async (
  profile: Profile
): Promise<{ provider: IdeaProviderName; ideas: RoutedOpportunityIdeaPayload[] }> => {
  for (const provider of ideaProviders) {
    try {
      const ideas = await provider.handler(profile);
      if (ideas && ideas.length > 0) {
        console.info("[AI Router] Provider success", {
          provider: provider.name,
          profileId: profile.id,
          ideaCount: ideas.length,
        });
        return { provider: provider.name, ideas };
      }

      console.warn("[AI Router] Provider returned no ideas", {
        provider: provider.name,
        profileId: profile.id,
      });
    } catch (error) {
      console.error(`[AI Router] Provider failure: ${provider.name}`, error);
    }
  }

  const fallbackIdeas = deterministicIdeas(profile);
  console.warn("[AI Router] Falling back to deterministic idea engine", {
    profileId: profile.id,
    ideaCount: fallbackIdeas.length,
  });
  return { provider: "fallback", ideas: fallbackIdeas };
};

const toOpportunityIdea = (idea: RoutedOpportunityIdeaPayload): OpportunityIdea => {
  const boundedSteps = idea.steps.slice(0, 6);
  if (boundedSteps.length === 0) {
    boundedSteps.push(
      "Define the execution plan",
      "Orchestrate the core workflow",
      "Capture insights and iterate"
    );
  }

  return {
    id: idea.id,
    title: idea.title,
    description: idea.description,
    category: idea.category,
    difficulty: idea.difficulty,
    estimatedTimeHours: idea.estimated_time_hours,
    estimatedCost: idea.estimated_cost,
    steps: boundedSteps,
  };
};

const deterministicPlaybook = (opportunity: Opportunity): { title: string; summary: string; steps: string[] } => ({
  title: `${opportunity.title} Execution Plan`,
  summary: `Structured execution plan for ${opportunity.title} focused on ${opportunity.category}.`,
  steps: [
    `Clarify the desired outcome and success metrics for ${opportunity.title}.`,
    `Sequence resources and stakeholders needed to deliver the opportunity.`,
    `Launch, monitor progress, and gather feedback for iteration.`,
  ],
});

const attemptOpenAIPlaybook = async (
  opportunity: Opportunity
): Promise<{ title: string; summary: string; steps: string[] } | null> => {
  if (!openaiClient) {
    return null;
  }

  try {
    const completion = await openaiClient.chat.completions.create({
      model: openAiPlaybookModel,
      temperature: 0.25,
      messages: [
        {
          role: "system",
          content: "You design concise step-by-step playbooks in strict JSON with keys title, summary, steps.",
        },
        {
          role: "user",
          content: `Opportunity: ${JSON.stringify(opportunity)}`,
        },
      ],
      response_format: { type: "json_object" },
    });

    const content = completion.choices[0]?.message?.content;
    if (!content) {
      throw new Error("OpenAI returned empty playbook content");
    }

    const parsed = safeJsonParse(content) as JsonRecord | null;
    if (!parsed) {
      throw new Error("OpenAI playbook JSON malformed");
    }

    const stepsSource = Array.isArray(parsed.steps) ? parsed.steps : [];
    const steps = stepsSource.map((step) => sanitizeText(step)).filter((step) => step.length > 0);

    return {
      title: sanitizeText(parsed.title) || `${opportunity.title} Playbook`,
      summary:
        sanitizeText(parsed.summary) || `Execution plan for ${opportunity.title}.`,
      steps: steps.length > 0 ? steps.slice(0, 8) : deterministicPlaybook(opportunity).steps,
    };
  } catch (error) {
    console.error("OpenAI playbook generation failed", error);
    return null;
  }
};

const attemptDeepSeekPlaybook = async (
  opportunity: Opportunity
): Promise<{ title: string; summary: string; steps: string[] } | null> => {
  if (!deepSeekClient) {
    return null;
  }

  try {
    const completion = await deepSeekClient.chat.completions.create({
      model: env.DEEPSEEK_PLAYBOOK_MODEL ?? "deepseek-chat",
      temperature: 0.25,
      messages: [
        {
          role: "system",
          content: "You design concise step-by-step playbooks in strict JSON with keys title, summary, steps.",
        },
        {
          role: "user",
          content: `Opportunity: ${JSON.stringify(opportunity)}`,
        },
      ],
      response_format: { type: "json_object" },
    });

    const content = completion.choices[0]?.message?.content;
    if (!content) {
      throw new Error("DeepSeek returned empty playbook content");
    }

    const parsed = safeJsonParse(content) as JsonRecord | null;
    if (!parsed) {
      throw new Error("DeepSeek playbook JSON malformed");
    }

    const stepsSource = Array.isArray(parsed.steps) ? parsed.steps : [];
    const steps = stepsSource.map((step) => sanitizeText(step)).filter((step) => step.length > 0);

    return {
      title: sanitizeText(parsed.title) || `${opportunity.title} Playbook`,
      summary:
        sanitizeText(parsed.summary) || `Execution plan for ${opportunity.title}.`,
      steps: steps.length > 0 ? steps.slice(0, 8) : deterministicPlaybook(opportunity).steps,
    };
  } catch (error) {
    console.error("DeepSeek playbook generation failed", error);
    return null;
  }
};

const deterministicEmbedding = (inputs: string[]): number[] => {
  const joined = inputs.join("|");
  const vectorSize = 1536;
  const results = new Array<number>(vectorSize);

  let seed = 0;
  for (let index = 0; index < joined.length; index += 1) {
    seed = (seed << 5) - seed + joined.charCodeAt(index);
    seed |= 0;
  }

  for (let i = 0; i < vectorSize; i += 1) {
    seed = (seed * 1664525 + 1013904223) | 0;
    results[i] = ((seed % 2000) - 1000) / 1000;
  }

  return results;
};

const attemptOpenAIEmbedding = async (inputs: string[]): Promise<number[] | null> => {
  if (!openaiClient) {
    return null;
  }

  try {
    const response = await openaiClient.embeddings.create({
      model: openAiEmbeddingModel,
      input: inputs.join("\n"),
    });

    const vector = response.data[0]?.embedding;
    if (!vector) {
      throw new Error("OpenAI returned empty embedding");
    }

    return Array.from(vector);
  } catch (error) {
    console.error("OpenAI embedding generation failed", error);
    return null;
  }
};

export const generateOpportunityIdeas = async (
  profile: Profile
): Promise<OpportunityIdea[]> => {
  try {
    const result = await routeOpportunityIdeas(profile);
    const ideas = result.ideas.map(toOpportunityIdea).filter((idea) => idea.steps.length > 0);

    if (ideas.length > 0) {
      console.info("[AI Router] Opportunity ideas ready", {
        provider: result.provider,
        profileId: profile.id,
        count: ideas.length,
      });
      return ideas;
    }

    console.warn("[AI Router] Routed ideas were empty, invoking deterministic fallback", {
      provider: result.provider,
      profileId: profile.id,
    });
  } catch (error) {
    console.error("[AI Router] Unexpected routing failure", error);
  }

  return deterministicIdeas(profile).map(toOpportunityIdea);
};

export const generatePlaybook = async (
  opportunity: Opportunity
): Promise<{ title: string; summary: string; steps: string[] }> => {
  const providers = [attemptOpenAIPlaybook, attemptDeepSeekPlaybook];
  for (const provider of providers) {
    const playbook = await provider(opportunity);
    if (playbook) {
      return playbook;
    }
  }

  return deterministicPlaybook(opportunity);
};

export const generateEmbeddingVector = async (inputs: string[]): Promise<number[]> => {
  const trimmed = inputs.map((value) => value.trim()).filter((value) => value.length > 0);
  if (trimmed.length === 0) {
    trimmed.push("opportunity");
  }

  const embedding = await attemptOpenAIEmbedding(trimmed);
  if (embedding) {
    return embedding;
  }

  return deterministicEmbedding(trimmed);
};
