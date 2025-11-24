import { randomUUID } from "node:crypto";
import path from "node:path";
import fs from "node:fs/promises";
import { listCommunityOpportunities } from "./marketplace";
import { getMarketPulseSummary } from "./marketIntel";
import { listAgentJobsForUser, getFollowerCounts } from "./db";
import type { CommunityOpportunity } from "../types";

interface ProposedColumn {
  table: string;
  column: string;
  type: string;
  nullable: boolean;
  defaultExpression?: string | null;
  reason: string;
  example?: string;
}

interface ProposedTable {
  name: string;
  columns: ProposedColumn[];
  reason: string;
  indexSuggestions: string[];
}

export interface SchemaProposal {
  id: string;
  createdAt: string;
  summary: string;
  impactScore: number;
  columns: ProposedColumn[];
  tables: ProposedTable[];
  signals: string[];
  baselineSample: {
    opportunitiesAnalyzed: number;
    reviewSample: number;
    agentSuccessSignal: number;
    trendingTags: string[];
  };
}

export interface SchemaEvaluation {
  safe: boolean;
  blockers: string[];
  warnings: string[];
  reversible: boolean;
  recommendedChecklist: string[];
}

interface MigrationApplication {
  filePath: string;
  statements: string[];
}

const PROPOSAL_CACHE_TTL_MS = 5 * 60 * 1000;
const MIGRATION_DIR = path.resolve(__dirname, "../../sql/migrations/autogen");

let cachedProposals: SchemaProposal[] = [];
let lastGeneratedAt = 0;
let generatedMigrations: string[] = [];

const sanitizeIdentifier = (value: string): string => value.replace(/[^a-z0-9_]/gi, "_");

const chunkSteps = (steps: string[], size: number): string[][] => {
  const groups: string[][] = [];
  for (let index = 0; index < steps.length; index += size) {
    groups.push(steps.slice(index, index + size));
  }
  return groups;
};

const sampleReviews = (opportunities: CommunityOpportunity[]): number => {
  return opportunities.reduce((total, entry) => total + (entry.reviewCount ?? 0), 0);
};

const computeAgentSuccessSignal = async (creatorIds: string[]): Promise<number> => {
  if (creatorIds.length === 0) {
    return 0;
  }

  let totalJobs = 0;
  let successfulJobs = 0;

  await Promise.all(
    creatorIds.map(async (creatorId) => {
      const jobs = await listAgentJobsForUser(creatorId, { limit: 12 });
      totalJobs += jobs.length;
      successfulJobs += jobs.filter((job) => job.status === "success").length;
    })
  );

  if (totalJobs === 0) {
    return 0;
  }

  return Number.parseFloat((successfulJobs / totalJobs).toFixed(2));
};

const buildOpportunitySignals = async (): Promise<{
  proposals: SchemaProposal[];
  summary: string[];
}> => {
  const trending = await listCommunityOpportunities({ filter: "trending" });
  const topRated = await listCommunityOpportunities({ filter: "top-rated" });
  const combinedListings = [...trending.slice(0, 12), ...topRated.slice(0, 6)];
  const uniqueById = new Map<string, CommunityOpportunity>();
  combinedListings.forEach((listing) => {
    const opportunity = listing.opportunity;
    if (!uniqueById.has(opportunity.id)) {
      uniqueById.set(opportunity.id, opportunity);
    }
  });
  const sample = Array.from(uniqueById.values());

  const followerCounts = await getFollowerCounts(sample.map((entry) => entry.userId));
  const agentSignal = await computeAgentSuccessSignal(sample.map((entry) => entry.userId));
  const marketPulse = await getMarketPulseSummary();
  const trendingTags = Object.entries(marketPulse.tagCounts)
    .sort(([, leftCount], [, rightCount]) => rightCount - leftCount)
    .slice(0, 10)
    .map(([tag]) => tag);
  const highRoi = sample.filter((entry) => (entry.roi ?? 0) >= 4);
  const longForm = sample.filter((entry) => entry.steps.length > 4);

  const signals: string[] = [];
  if (highRoi.length > 0) {
    signals.push(`${highRoi.length} high-ROI opportunities lack confidence intervals.`);
  }
  if (longForm.length > 0) {
    signals.push(`${longForm.length} opportunities have long-form steps without progress checkpoints.`);
  }
  if (agentSignal > 0) {
    signals.push(`Agent collaboration success rate across creators clocks in at ${agentSignal * 100}%`);
  }
  if (trendingTags.length > 0) {
    signals.push(`Community tag momentum concentrates around ${trendingTags.slice(0, 5).join(", ")}.`);
  }

  const reviewSample = sampleReviews(sample);

  const proposedColumns: ProposedColumn[] = [];

  if (highRoi.length > 0) {
    proposedColumns.push({
      table: "opportunities",
      column: "roi_confidence",
      type: "numeric",
      nullable: true,
      defaultExpression: null,
      reason: "Capture AI-derived confidence intervals for ROI projections sourced from community signals.",
      example: "0.82",
    });
  }

  if (agentSignal > 0.2) {
    proposedColumns.push({
      table: "agent_jobs",
      column: "collaboration_context",
      type: "jsonb",
      nullable: true,
      defaultExpression: "'{}'::jsonb",
      reason: "Persist structured metadata when agent-to-agent collaboration occurs for traceability.",
      example: '{"coordinator":"multi","handoff":2}',
    });
  }

  if (longForm.length > 0) {
    proposedColumns.push({
      table: "playbook_steps",
      column: "checkpoint_metric",
      type: "text",
      nullable: true,
      defaultExpression: null,
      reason: "Associate measurable metrics with deep execution steps generated from community playbooks.",
      example: "Launch readiness index",
    });
  }

  const proposedTables: ProposedTable[] = [];

  if (trendingTags.length > 0) {
    proposedTables.push({
      name: "market_trend_snapshots",
      reason: "Track evolving tag momentum so OpportunityOS can self-tune ranking inputs without manual SQL.",
      indexSuggestions: ["CREATE INDEX IF NOT EXISTS market_trend_snapshots_recorded_at_idx ON market_trend_snapshots (recorded_at DESC)", "CREATE INDEX IF NOT EXISTS market_trend_snapshots_tag_idx ON market_trend_snapshots (tag)"],
      columns: [
        {
          table: "market_trend_snapshots",
          column: "id",
          type: "uuid",
          nullable: false,
          defaultExpression: "gen_random_uuid()",
          reason: "Primary key",
        },
        {
          table: "market_trend_snapshots",
          column: "tag",
          type: "text",
          nullable: false,
          defaultExpression: null,
          reason: "Normalized trend tag",
        },
        {
          table: "market_trend_snapshots",
          column: "momentum",
          type: "numeric",
          nullable: false,
          defaultExpression: "0",
          reason: "Composite score derived from ingestion frequency and creator engagement",
        },
        {
          table: "market_trend_snapshots",
          column: "recorded_at",
          type: "timestamptz",
          nullable: false,
          defaultExpression: "now()",
          reason: "Timestamp for snapshot window",
        },
      ],
    });
  }

  if (sample.length > 0) {
    proposedTables.push({
      name: "creator_growth_snapshots",
      reason: "Persist creator-level growth signals (reviews, followers, agent success) for incentive loop automation.",
      indexSuggestions: [
        "CREATE UNIQUE INDEX IF NOT EXISTS creator_growth_snapshots_creator_period_idx ON creator_growth_snapshots (creator_id, period_start)",
      ],
      columns: [
        {
          table: "creator_growth_snapshots",
          column: "id",
          type: "uuid",
          nullable: false,
          defaultExpression: "gen_random_uuid()",
          reason: "Primary key",
        },
        {
          table: "creator_growth_snapshots",
          column: "creator_id",
          type: "uuid",
          nullable: false,
          defaultExpression: null,
          reason: "Creator identifier",
        },
        {
          table: "creator_growth_snapshots",
          column: "follower_count",
          type: "integer",
          nullable: false,
          defaultExpression: "0",
          reason: "Follower count at snapshot time",
        },
        {
          table: "creator_growth_snapshots",
          column: "review_velocity",
          type: "numeric",
          nullable: false,
          defaultExpression: "0",
          reason: "Rolling review velocity for the period",
        },
        {
          table: "creator_growth_snapshots",
          column: "agent_success_rate",
          type: "numeric",
          nullable: false,
          defaultExpression: "0",
          reason: "Agent job success rate to blend into incentive weighting",
        },
        {
          table: "creator_growth_snapshots",
          column: "period_start",
          type: "date",
          nullable: false,
          defaultExpression: "current_date",
          reason: "Snapshot boundary",
        },
      ],
    });
  }

  const followersTotal = Array.from(followerCounts.values()).reduce((total, value) => total + value, 0);

  const proposal: SchemaProposal = {
    id: randomUUID(),
    createdAt: new Date().toISOString(),
    summary: "Introduce analytical columns and growth telemetry tables to unlock autonomous schema evolution.",
    impactScore: Number.parseFloat((signals.length * 1.5 + followersTotal * 0.01 + agentSignal * 4).toFixed(2)),
    columns: proposedColumns,
    tables: proposedTables,
    signals,
    baselineSample: {
      opportunitiesAnalyzed: sample.length,
      reviewSample,
      agentSuccessSignal: agentSignal,
        trendingTags: trendingTags.slice(0, 6),
    },
  };

  return {
    proposals: [proposal],
    summary: signals,
  };
};

export const proposeNewFields = async (): Promise<SchemaProposal[]> => {
  const now = Date.now();
  if (cachedProposals.length > 0 && now - lastGeneratedAt < PROPOSAL_CACHE_TTL_MS) {
    return cachedProposals;
  }

  const { proposals } = await buildOpportunitySignals();
  cachedProposals = proposals;
  lastGeneratedAt = now;
  return cachedProposals;
};

export const getProposalById = (proposalId: string): SchemaProposal | undefined => {
  return cachedProposals.find((proposal) => proposal.id === proposalId);
};

const validateColumn = (column: ProposedColumn, blockers: string[], warnings: string[]) => {
  const identifierPattern = /^[a-zA-Z_][a-zA-Z0-9_]*$/;
  if (!identifierPattern.test(column.table)) {
    blockers.push(`Invalid table identifier: ${column.table}`);
  }
  if (!identifierPattern.test(column.column)) {
    blockers.push(`Invalid column identifier: ${column.column}`);
  }
  const dangerousTokens = /(drop|delete|truncate|cascade)/i;
  if (dangerousTokens.test(column.type)) {
    blockers.push(`Type definition contains unsafe token for ${column.table}.${column.column}`);
  }
  if (column.defaultExpression && dangerousTokens.test(column.defaultExpression)) {
    blockers.push(`Default expression contains unsafe token for ${column.table}.${column.column}`);
  }
  if (!column.nullable && column.defaultExpression === null) {
    warnings.push(`Non-null column ${column.table}.${column.column} missing default expression.`);
  }
};

const validateTable = (table: ProposedTable, blockers: string[], warnings: string[]) => {
  const identifierPattern = /^[a-zA-Z_][a-zA-Z0-9_]*$/;
  if (!identifierPattern.test(table.name)) {
    blockers.push(`Invalid table name: ${table.name}`);
  }
  table.columns.forEach((column) => validateColumn(column, blockers, warnings));
  table.indexSuggestions.forEach((statement) => {
    if (/drop/i.test(statement)) {
      blockers.push(`Unsafe keyword detected inside index suggestion for ${table.name}`);
    }
  });
};

export const evaluateSchemaProposal = (
  proposal: SchemaProposal,
  selectedColumns?: string[]
): SchemaEvaluation => {
  const blockers: string[] = [];
  const warnings: string[] = [];

  const columnLookup = new Set<string>(selectedColumns ?? []);
  const candidateColumns = proposal.columns.filter((column) => {
    if (columnLookup.size === 0) {
      return true;
    }
    const key = `${column.table}.${column.column}`;
    return columnLookup.has(key);
  });

  candidateColumns.forEach((column) => validateColumn(column, blockers, warnings));
  proposal.tables.forEach((table) => validateTable(table, blockers, warnings));

  return {
    safe: blockers.length === 0,
    blockers,
    warnings,
    reversible: true,
    recommendedChecklist: [
      "Peer review proposed SQL",
      "Run migrations in staging",
      "Monitor market ingestion for anomalies",
    ],
  };
};

const formatColumnStatement = (column: ProposedColumn): string => {
  const parts = [
    `ALTER TABLE ${sanitizeIdentifier(column.table)}`,
    `ADD COLUMN IF NOT EXISTS ${sanitizeIdentifier(column.column)} ${column.type}`,
  ];
  if (column.defaultExpression) {
    parts.push(`DEFAULT ${column.defaultExpression}`);
  }
  if (!column.nullable) {
    parts.push("NOT NULL");
  }
  return `${parts.join(" ")};`;
};

const formatTableStatements = (table: ProposedTable): string[] => {
  const lines: string[] = [];
  const columns = table.columns
    .map((column) => {
      const pieces = [sanitizeIdentifier(column.column), column.type];
      if (!column.nullable) {
        pieces.push("NOT NULL");
      }
      if (column.defaultExpression) {
        pieces.push(`DEFAULT ${column.defaultExpression}`);
      }
      return `  ${pieces.join(" ")}`;
    })
    .join(",\n");

  lines.push(`CREATE TABLE IF NOT EXISTS ${sanitizeIdentifier(table.name)} (\n${columns}\n);`);
  table.indexSuggestions.forEach((statement) => {
    lines.push(`${statement.trim().endsWith(";") ? statement.trim() : `${statement.trim()};`}`);
  });
  return lines;
};

export const applySafeMigrations = async (
  proposal: SchemaProposal,
  selectedColumns?: string[]
): Promise<MigrationApplication> => {
  const evaluation = evaluateSchemaProposal(proposal, selectedColumns);
  if (!evaluation.safe) {
    throw new Error(`Proposal ${proposal.id} failed safety evaluation: ${evaluation.blockers.join(", ")}`);
  }

  const columnLookup = new Set<string>(selectedColumns ?? []);
  const chosenColumns = proposal.columns.filter((column) => {
    if (columnLookup.size === 0) {
      return true;
    }
    return columnLookup.has(`${column.table}.${column.column}`);
  });

  if (chosenColumns.length === 0 && proposal.tables.length === 0) {
    throw new Error("No schema changes selected for migration generation");
  }

  await fs.mkdir(MIGRATION_DIR, { recursive: true });

  const timestamp = new Date().toISOString().replace(/[^0-9]/g, "").slice(0, 14);
  const fileName = `${timestamp}_${proposal.id.slice(0, 8)}.sql`;
  const filePath = path.resolve(MIGRATION_DIR, fileName);

  const statements: string[] = [];
  statements.push("-- ------------------------------------------------------------");
  statements.push(`-- Proposal ID: ${proposal.id}`);
  statements.push("-- Generated by Evolution Engine. Review before applying.");
  statements.push("-- ------------------------------------------------------------");
  statements.push("BEGIN;");

  chosenColumns.forEach((column) => {
    statements.push(formatColumnStatement(column));
  });

  proposal.tables.forEach((table) => {
    formatTableStatements(table).forEach((statement) => statements.push(statement));
  });

  statements.push("COMMIT;");
  statements.push("-- Manual verification required prior to execution.");

  await fs.writeFile(filePath, `${statements.join("\n")}\n`, "utf8");
  generatedMigrations.push(filePath);

  return { filePath, statements };
};

export const getEvolutionSafetyStatus = () => ({
  autoApplyEnabled: false,
  cachedProposalCount: cachedProposals.length,
  lastGeneratedAt: lastGeneratedAt ? new Date(lastGeneratedAt).toISOString() : null,
  generatedMigrations: [...generatedMigrations],
});
