const assert = require("node:assert");
const path = require("node:path");

const rootDir = path.resolve(__dirname, "..");
const backendDist = path.resolve(rootDir, "backend", "dist");

process.env.SUPABASE_FORCE_FALLBACK = "true";
process.env.OPENAI_API_KEY = process.env.OPENAI_API_KEY ?? "";

const loadModule = (relativePath) => {
  // eslint-disable-next-line import/no-dynamic-require, global-require
  return require(path.join(backendDist, relativePath));
};

const main = async () => {
  const db = loadModule("services/db.js");
  const marketIntel = loadModule("services/marketIntel.js");

  const profileId = "99990000-1111-2222-3333-444455556666";
  await db.upsertProfile({
    id: profileId,
    email: "market-script@example.com",
    name: "Market Script",
    skills: ["automation"],
    interests: ["monetization"],
  });

  const opportunityId = "77770000-1111-2222-3333-444455556666";
  await db.insertOpportunity({
    id: opportunityId,
    userId: profileId,
    title: "Automate Your Creator Stack",
    description: "Bundle software, tools, training, and services into a recurring workflow.",
    category: "Automation",
    difficulty: "medium",
    estimatedTimeHours: 10,
    estimatedCost: 500,
    vectorEmbedding: null,
  });

  await db.upsertMarketInsightMeta({
    opportunityId,
    source: "ScriptSeed",
    tags: ["automation", "software"],
    popularity: 92,
    roiScore: 18,
  });

  const summary = await marketIntel.getMarketPulseSummary();
  assert.ok(Array.isArray(summary.recent), "Market recent payload must be array");
  assert.ok(summary.recent.length >= 1, "Seeded market entry should surface in summary");
  assert.ok(summary.last24hCount >= 1, "Recent counter should include seeded entry");
  assert.ok(summary.tagCounts.automation >= 1, "Tag counter should include automation tag");
  assert.ok(summary.sourceCounts.ScriptSeed >= 1, "Source counter should include ScriptSeed");

  const duplicates = await marketIntel.isDuplicateOrTooSimilar([0.1, 0.2, 0.3, 0.4], "Automate Your Creator Stack");
  assert.strictEqual(duplicates, true, "Duplicate detection should trigger for identical title");

  console.log("Market validation passed. Market intelligence checks succeeded.");
};

main().catch((error) => {
  console.error("Market validation failed:", error);
  process.exitCode = 1;
});
