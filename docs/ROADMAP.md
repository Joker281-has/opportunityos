# OpportunityOS Roadmap

## Completed: Phase 7 – Platform Flywheel
- Extended the Supabase schema with `community_opportunities`, `opportunity_reviews`, `followers`, and `user_profiles_ext`, plus deterministic fallbacks and RLS policies.
- Delivered marketplace + social services covering community opportunity creation, review lifecycle, follow graph, discovery scoring, and social feed aggregation.
- Launched frontend community marketplace, opportunity detail console, social graph dashboard, CreatorCard component, and discovery pulse widgets across dashboard + marketplace.
- Added validation coverage (`npm run validate:community`) and documentation updates for community, social, and discovery endpoints.
- Shipped agent orchestration with queue + worker (`agent_jobs`, `agent_outputs`), API surface, frontend status polling, and validation coverage (`npm run validate:agents`).

## Completed: Phase 5 – Monetization Engine
- Added billing + subscription tables with RLS, seeded Pro Monthly / Pro Yearly plans, and deterministic checkout flows.
- Delivered simulated Stripe webhook, revenue logging, affiliate attribution, and paywalled premium features across the app.
- Shipped dashboard revenue engine, upgrade page, monetization validation suite, and documentation updates for billing + market endpoints.

## Completed: Phase 3 – Opportunity Graph
- Landed graph-first data model with `skills`, `user_skills`, and `opportunity_skills` tables plus RLS-safe policies.
- Automated skill extraction during opportunity generation and profile initialization to keep graph edges fresh without manual tagging.
- Shipped `GET /graph/user/:userId` and an interactive Opportunity Map view, including dashboard insights (leveraged vs. underutilized skills).
- Added CI coverage (`npm run validate:graph`) to guarantee the graph stays populated and structurally sound.

## Phase 4: Market Intelligence Ingest
- Ingest curated external signals (market trend reports, job data, community feeds) into a normalized intelligence layer.
- Map trends to opportunity categories/skills, enriching graph edges with demand scores and time-sensitive weights.
- Extend ranking to blend personal fit with market momentum, gating experimental AI prompts behind feature flags.
- Surface “emerging opportunities” in the dashboard and graph UI with provenance back to ingested datasets.

## Q1: Foundation Hardening
- Implement Supabase Auth to replace mock login.
- Add request validation and schema enforcement with Zod.
- Introduce structured logging (Pino) and metrics (OpenTelemetry) in the backend.
- Expand seed data set with multiple personas and opportunity categories.

## Q2: Personalization
- Capture explicit goals during onboarding to improve opportunity matching.
- Generate vector embeddings and integrate similarity search for opportunity ranking.
- Launch notification system (email + in-app) for new opportunity drops.
- Add analytics dashboard summarizing opportunity performance and feedback trends.

## Q3: Collaboration
- Support shared workspaces with collaborative playbooks and role-based access.
- Build real-time playbook editing powered by Supabase Realtime.
- Release OpportunityOS mobile apps leveraging the existing REST API.
- Integrate calendar sync for scheduling playbook steps.

## Q4: Monetization & Scale
- Introduce premium tiers with advanced AI models and deeper analytics.
- Add billing integration (Stripe) with usage-based plans.
- Deploy multi-region infrastructure with CDN-backed frontend and geo-redundant API.
- Establish partner ecosystem with third-party opportunity templates and data sources.
