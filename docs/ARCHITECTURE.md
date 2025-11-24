# OpportunityOS Architecture

OpportunityOS is a personal economic operating system delivered as a TypeScript monorepo. The stack is intentionally streamlined for rapid iteration, local development, and production deployments to Render, Vercel, and Supabase.

## High-Level Overview

- **Frontend**: Next.js 14 (App Router) + React Server Components + Tailwind CSS for a responsive, dark-themed SaaS dashboard.
- **Backend**: Node.js + Express + TypeScript. The API exposes profile initialization, opportunity feeds, opportunity details, and feedback submission.
- **Database**: Supabase (PostgreSQL + pgvector) manages structured data, vector storage, and authentication-friendly RLS.
- **AI Layer**: OpenAI GPT models generate opportunity ideas and playbooks with deterministic fallbacks for offline development.
- **Dev Workflow**: Root `package.json` orchestrates concurrent backend and frontend dev servers. Docker Compose optionally boots a local Postgres + pgvector instance.

## Module Responsibilities

| Module | Responsibilities |
| --- | --- |
| `/backend` | Express API, Supabase service layer, AI integrations, business logic |
| `/frontend` | Authentication mock, onboarding flow, dashboard feed, opportunity detail views, feedback loop |
| `/sql` | Schema, seeds, and Row Level Security policies deployable directly to Supabase |
| `/docs` | Engineering reference, API contracts, deployment guides, AI strategy, roadmap |

## Key Data Flow

1. **Profile Initialization**: Frontend onboarding posts to `POST /profile/init`. Backend upserts to Supabase and returns a profile ID persisted client-side.
2. **Opportunity Feed**: Frontend dashboard calls `GET /opportunities/feed?userId=...`. Backend fetches stored opportunities or generates new ones (Supabase + OpenAI fallback) before returning a normalized feed.
3. **Opportunity Detail**: Frontend retrieves playbook details via `GET /opportunities/:id`. Missing playbooks trigger on-demand AI generation and persistence.
4. **Feedback Loop**: Dashboard detail view posts structured feedback to `POST /opportunities/:id/feedback`, which writes to Supabase for future analytics.

## Opportunity Graph

- **Graph Model**: Postgres tables `skills`, `user_skills`, and `opportunity_skills` persist explicit relationships between users, their capabilities, and recommended opportunities. Normalized names plus proficiency/importance scores allow weighted analytics.
- **Graph Builder**: `backend/src/services/graph.ts` synthesizes the graph via `buildOpportunityGraphForUser`, combining ranked opportunities, persisted skill links, and fit reports. The service runs without external AI dependencies and gracefully degrades when data is sparse.
- **API Surface**: `GET /graph/user/:userId` exposes the opportunity graph as nodes and weighted edges. Nodes carry metadata (score, returnOnEffort) for direct visualization and analytics usage.
- **Frontend Map**: `/graph` renders an interactive SVG map that highlights user → skill → opportunity connections. The dashboard reuses the same endpoint to surface leveraged vs. underutilized skills.

## Monetization Engine

- **Data Model**: Tables `products`, `subscriptions`, `affiliate_links`, and `revenue_events` capture tiered plans, active billing relationships, auto-generated affiliate templates, and monetization activity. Each table includes deterministic seeds and service-role-only write policies.
- **Billing Service**: `backend/src/services/billing.ts` handles checkout session creation, webhook activation, subscription state queries, and cancellation. In fallback mode it relies on the in-memory store with seeded plans, enabling local + CI determinism.
- **Routes**: `/billing/*` exposes product listing, checkout, webhook simulation, status, and cancellation endpoints. `/market/recent` surfaces market intelligence rollups, while `/opportunities/:id/affiliate` returns monetization hooks per opportunity.
- **Dashboard Experience**: The frontend `Revenue Engine` panel combines billing status, affiliate metadata, and market pulse analytics. `components/Paywall` and `components/ProFeature` gate premium surfaces (Opportunity Map, market feed, ROI analytics, skill-gap forecasting, downloadable playbooks) behind the subscription check.
- **Validation**: `npm run validate:monetization` loads the compiled backend, asserts plan seeding, checkout determinism, subscription state transitions, affiliate persistence, and paywall copy. `npm run validate:market` confirms market pulse aggregation and duplicate detection without external network dependencies.

## Cross-Cutting Concerns

- **Configuration**: `.env` values power the backend; frontend expects `NEXT_PUBLIC_BACKEND_URL`. Render and Vercel inject identical variables for production parity.
- **Error Handling**: Services catch and log errors, returning sanitized responses to the client. AI calls gracefully fallback to deterministic generators.
- **Security**: Supabase RLS polices restrict access by `auth.uid()` while service role credentials grant full API permissions.
- **Observability**: The API exposes `/health` for uptime checks. Structured logging can be layered in via middleware without refactoring core services.

## Extensibility

- **Mobile**: Future mobile clients can consume the same Express API. Authentication and session endpoints can be layered on without restructuring.
- **AI Providers**: Abstracted AI service allows swapping OpenAI for self-hosted or alternative providers.
- **Vector Search**: Stored embeddings position the product for later semantic recommendation engines using Supabase's pgvector features.

## Community Marketplace


## Agent Orchestration

- **Data Model**: Tables `agent_jobs` and `agent_outputs` persist queued runs, execution state, and structured step outputs. Triggers maintain `updated_at` timestamps; RLS grants service-role writes with per-user read access.
- **Service Layer**: `backend/src/services/agents.ts` hydrates agent jobs, promotes community opportunities into executable playbooks, and streams execution output through a deterministic in-process worker. Jobs transition through `queued → running → success/failed/canceled` with structured logs and JSON outputs per step.
- **API Surface**: `/agents/jobs` queues new runs (direct opportunity or community promotion), `/agents/jobs/:id` returns job detail with outputs, `/agents/jobs?userId=` lists history, and `/agents/jobs/:id/cancel` stops in-flight work.
- **Frontend Integration**: The community detail sidebar exposes a "Run Opportunity Agent" CTA that polls job status, shows execution logs, and renders structured outputs as the worker progresses.
- **Validation**: `npm run validate:agents` initializes a profile, asserts successful execution for both first-party and community-promoted opportunities, and verifies the presence of contextual, analysis, and next-action outputs per run.
## Social Graph

- **Graph Integration**: `buildOpportunityGraphForUser` now merges community opportunities, creator nodes, and follower relationships alongside skills and AI-ranked opportunities. Edges are weighted for social relevance, skill overlap, and user similarity, enabling richer serialization for analytics and visualizations.
- **Social Feed**: `GET /community/social` returns follow personas, recommended creators, contributor leaderboards, activity streams, new drops, high-rated reviews, and curated opportunities from followed creators. The frontend `/social` route presents a two-panel console anchored by `CreatorCard` interactions.
