# AI Strategy

OpportunityOS blends deterministic logic with generative AI to deliver reliable opportunity insights while remaining functional offline.

## Objectives

1. Provide high-quality, context-aware opportunity recommendations.
2. Generate execution-ready playbooks with a consistent structure.
3. Maintain deterministic fallbacks to support development and cost control.

## Current Implementation

- **Multi-model routing**: `backend/src/services/ai.ts` attempts OpenAI first, then DeepSeek, before falling back to seeded deterministic generators. Responses are parsed through strict JSON schema validation, producing a typed payload (id, title, description, category, difficulty, estimated_time_hours, estimated_cost, steps).
- **Playbook synthesis**: The same service generates execution playbooks with JSON-safe prompts, ensuring fallback parity with deterministic playbooks if providers fail.
- **Ranking engine**: `backend/src/services/ranking.ts` scores every opportunity with a composite metric (skill match, interest match, difficulty fit, time, cost, vector similarity, and “Return on Effort”).
- **Fit report**: Opportunity responses include a fit report (skills matched, missing skills, interest alignment) generated via the ranking context so frontend surfaces the gap analysis.
- **Persistence & embeddings**: `backend/src/services/opportunityGenerator.ts` stores opportunity embeddings immediately, writes playbooks/steps, and applies similarity boosting using pgvector search to keep recommendations relevant.
- **Graph enrichment**: Opportunity generation now extracts canonical skill tokens from descriptions, steps, and fit reports, storing them in dedicated graph tables with weighted importance. Profile initialization performs a similar skill upsert with default proficiencies, giving the graph service consistent signals without additional AI calls.
- **Monetization enrichment**: During opportunity persistence, rule-based classifiers detect monetizable keywords (software, tools, training, services), generate affiliate link templates, and persist them alongside market metadata so the dashboard can expose revenue-ready plays without extra AI calls.
- **Community enrichment**: User-generated opportunities pass through the same deterministic skill extraction and embedding pipeline (down-sampled to 768 dimensions) before persistence. Discovery scoring blends review velocity, follower momentum, and ROI heuristics so community inventory participates in ranking, graph edges, and flywheel analytics without extra provider calls.
- **Agent orchestration**: The agent worker executes deterministic context → analysis → next-action pipelines, promoting community submissions into structured playbooks when necessary so agent runs stay predictable in CI and offline environments.

## Prompt Design

- Opportunity generation prompt includes the full profile payload and mandates the structured JSON schema. Strict parsing rejects malformed payloads so the router can fall back or retry.
- Playbook prompts return `title`, `summary`, and `steps` arrays; responses pass through the same JSON safety net before persisting.

## Data Persistence

- Generated opportunities, playbooks, and steps are saved immediately after scoring so ranking order is preserved (`Generate → Score → Sort → Save → Return`).
- Embeddings are generated per-profile/opportunity (OpenAI → deterministic fallback) and stored alongside the record. A pgvector IVFFlat index plus the `search_opportunities_by_embedding` RPC enables similarity lookups and scoring boosts.

## Error Resilience

- Each provider call uses schema validation, logging failures for recovery.
- Multi-model routing logs provider attempts, applies deterministic fallback when necessary, and still returns canonical JSON to the API.
- Similarity boosts and ranking gracefully degrade if Supabase vector search is unavailable (memory-store cosine fallback).

## Future Enhancements

1. **Active learning**: Fold feedback logs into the ranking weights and Return-on-Effort calibration over time.
2. **Dynamic provider weighting**: Track model success rates and latencies to adapt routing choices per tenant.
3. **Contextual retrieval**: Blend pgvector search results into prompts (RAG) when generating new ideas or playbooks.
4. **Budget governance**: Add per-user/provider throttles and observability for AI spend vs. ROI.
5. **Hybrid embeddings**: Experiment with local embedding backends to reduce reliance on remote providers while keeping deterministic fallbacks.
