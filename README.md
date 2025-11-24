# OpportunityOS

OpportunityOS is a personal economic operating system delivering AI-guided opportunity discovery, structured playbooks, and continuous feedback loops. This monorepo contains the full production-ready stack required to run locally and deploy to Render, Vercel, and Supabase without modification.

## Repository Structure

- `backend/` – Node.js + TypeScript Express API (profiles, opportunities, playbooks, feedback)
- `frontend/` – Next.js 14 App Router client with Tailwind CSS and TypeScript
- `sql/` – Supabase schema, seeds, and Row Level Security policies
- `docs/` – Architecture, API reference, database schema, deployment, AI strategy, and roadmap
- `.env.example` – Shared environment template for backend and frontend

## Getting Started

```bash
# Install monorepo dependencies
npm install

# Run backend + frontend concurrently
npm run dev
```

Or run each service individually for focused development:

```bash
cd backend
npm install
npm run dev

cd ../frontend
npm install
npm run dev
```

## Environment Variables

Copy `.env.example` to `.env` (backend) and `.env.local` (frontend) and supply the following values:

- `SUPABASE_URL`
- `SUPABASE_SERVICE_KEY`
- `OPENAI_API_KEY`
- `PORT`
- `NEXT_PUBLIC_BACKEND_URL`
 - `NEXT_PUBLIC_SUPABASE_URL`
 - `NEXT_PUBLIC_SUPABASE_ANON_KEY`

The backend uses `dotenv` to load environment variables at runtime. The frontend expects variables to be defined at build time.

## Database

Apply `sql/schema.sql`, `sql/seed.sql`, and `sql/policies.sql` in Supabase. A `docker-compose.yml` is included for running a local PostgreSQL + pgvector instance when needed.

## Documentation

Start with `docs/ARCHITECTURE.md` for an overview, then dive into API contracts, database schema, deployment instructions, AI strategy, and roadmap details.

## Validation Suite

After building (`npm run build`), you can execute the targeted validation commands:

```bash
npm run validate
npm run validate:ai
npm run validate:graph
npm run validate:market
npm run validate:monetization
npm run validate:community
npm run validate:agents
npm run validate:multiagent
```

Each script runs deterministic checks for its subsystem (core API, AI fallbacks, graph integrity, market intelligence, monetization engine, community marketplace, agent orchestration, and multi-agent workflows respectively).
