# Deployment Guide

OpportunityOS ships to Supabase (database), Render (backend), and Vercel (frontend). This document covers configuration and deployment steps for each environment.

## Prerequisites

- Supabase project (free tier acceptable)
- Render account with access to Node web services
- Vercel account connected to your repository
- OpenAI API key (optional but recommended)

## Supabase

1. Create a new Supabase project.
2. In the SQL editor, run the files in order:
   - `sql/schema.sql`
   - `sql/seed.sql`
   - `sql/policies.sql`
3. In Project Settings → Database → Connection Info, copy the `Project URL` and `Service Role` key for backend configuration.
4. (Optional) Enable pgvector via Database Extensions if not already enabled.

## Backend (Render)

1. Commit your repository and connect it to Render.
2. Create a new Web Service:
   - **Environment**: Node
   - **Build Command**: `npm install && npm run build`
   - **Start Command**: `npm run start`
3. Configure Environment Variables:
   - `SUPABASE_URL`
   - `SUPABASE_SERVICE_KEY`
   - `OPENAI_API_KEY` (optional)
   - `PORT` (Render injects a port; leave `4000` default or use `$PORT` in start command)
4. Render will use `backend/render.yaml` for infrastructure-as-code deployments if preferred.

## Frontend (Vercel)

1. Import the repository into Vercel.
2. Set the following environment variables for the project:
   - `NEXT_PUBLIC_BACKEND_URL` → Render deployment URL (e.g., `https://opportunityos-backend.onrender.com`)
3. Build command defaults to `next build`; output directory is `.next`.
4. Deploy; Vercel provides the production URL for the frontend.

## Local Development

```
npm install
npm run dev
```

This runs backend and frontend concurrently. To operate independently:

```
cd backend
npm install
npm run dev

cd ../frontend
npm install
npm run dev
```

The backend uses `dotenv` to load `.env`. The frontend reads environment variables from `.env.local` (Next.js convention).

## Optional: Local Postgres

Use `docker-compose.yml` to boot a local pgvector-enabled Postgres instance:

```
docker compose up -d
```

Apply `sql/schema.sql` and `sql/seed.sql` as needed. Update backend `.env` with the local connection string.

## Post-Deployment Checklist

- Verify `/health` on Render responds with `{ "status": "ok" }`.
- Load the dashboard via Vercel to confirm API connectivity.
- Submit feedback through the opportunity detail page and confirm record creation in Supabase.
