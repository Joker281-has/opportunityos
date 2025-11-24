# OpportunityOS Database Schema

OpportunityOS relies on Supabase (PostgreSQL + pgvector). Schema files live in `/sql` and can be executed via the Supabase SQL editor or CLI.

## Extensions

- `pgcrypto` – Generates UUIDs via `gen_random_uuid()`.
- `vector` – Stores dense vector embeddings for future semantic search.

## Enumerations

- `difficulty_level` – `low`, `medium`, `high`.

## Tables

### `profiles`
| Column | Type | Notes |
| --- | --- | --- |
| `id` | `uuid` | Primary key, default `gen_random_uuid()` |
| `email` | `text` | Unique constraint |
| `name` | `text` | Display name |
| `skills` | `text[]` | Array of skill tags |
| `interests` | `text[]` | Array of interest tags |
| `created_at` | `timestamptz` | Default `now()` UTC |
| `updated_at` | `timestamptz` | Auto-updated trigger |

### `opportunities`
| Column | Type | Notes |
| --- | --- | --- |
| `id` | `uuid` | Primary key |
| `user_id` | `uuid` | FK → `profiles.id` |
| `title` | `text` | Opportunity headline |
| `description` | `text` | Detailed description |
| `category` | `text` | Thematic category |
| `difficulty` | `difficulty_level` | Defaults to `medium` |
| `estimated_time_hours` | `integer` | Estimated execution time |
| `estimated_cost` | `numeric(12,2)` | Estimated budget |
| `vector_embedding` | `vector(1536)` | Optional pgvector payload |
| `created_at` | `timestamptz` | Default `now()` UTC |

### `playbooks`
| Column | Type | Notes |
| --- | --- | --- |
| `id` | `uuid` | Primary key |
| `opportunity_id` | `uuid` | FK → `opportunities.id` |
| `title` | `text` | Playbook name |
| `summary` | `text` | High-level description |
| `created_at` | `timestamptz` | Default `now()` UTC |

### `playbook_steps`
| Column | Type | Notes |
| --- | --- | --- |
| `id` | `uuid` | Primary key |
| `playbook_id` | `uuid` | FK → `playbooks.id` |
| `step_number` | `integer` | Ordered steps (unique with playbook) |
| `content` | `text` | Step instructions |
| `created_at` | `timestamptz` | Default `now()` UTC |

### `feedback_logs`
| Column | Type | Notes |
| --- | --- | --- |
| `id` | `uuid` | Primary key |
| `opportunity_id` | `uuid` | FK → `opportunities.id` |
| `rating` | `integer` | 1–5 rating |
| `feedback` | `text` | Qualitative notes |
| `created_at` | `timestamptz` | Default `now()` UTC |

## Row Level Security

- Service role has full privileges on all tables (enabling backend automation).
- Authenticated users can select rows scoped to their `auth.uid()` across profiles, opportunities, playbooks, steps, and feedback.

## Seed Data

`/sql/seed.sql` provisions:
- Demo profile with curated skills/interests.
- One opportunity, playbook, and three steps.
- Sample feedback log.

## Operational Notes

- Apply schema before policies to ensure RLS references valid tables.
- For local development, `docker-compose.yml` launches postgres with pgvector, but Supabase remains the system of record.
- Vector embeddings can be updated later via OpenAI or other providers without altering table definitions.
