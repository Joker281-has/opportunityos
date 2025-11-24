-- OpportunityOS Supabase schema
create extension if not exists "pgcrypto";
create extension if not exists "vector";

drop type if exists difficulty_level cascade;
create type difficulty_level as enum ('low', 'medium', 'high');

drop table if exists opportunity_reviews cascade;
drop table if exists followers cascade;
drop table if exists community_opportunities cascade;
drop table if exists user_profiles_ext cascade;
drop table if exists revenue_events cascade;
drop table if exists affiliate_links cascade;
drop table if exists subscriptions cascade;
drop table if exists products cascade;
drop table if exists agent_outputs cascade;
drop table if exists agent_jobs cascade;
drop table if exists market_intel_meta cascade;
drop table if exists market_intel_log cascade;
drop table if exists opportunity_skills cascade;
drop table if exists user_skills cascade;
drop table if exists skills cascade;
drop table if exists feedback_logs cascade;
drop table if exists playbook_steps cascade;
drop table if exists playbooks cascade;
drop table if exists opportunities cascade;
drop table if exists profiles cascade;

create table profiles (
    id uuid primary key default gen_random_uuid(),
    email text not null unique,
    name text not null,
    skills text[] not null default '{}',
    interests text[] not null default '{}',
    created_at timestamptz not null default timezone('utc', now()),
    updated_at timestamptz not null default timezone('utc', now())
);

create table user_profiles_ext (
    user_id uuid primary key references profiles(id) on delete cascade,
    avatar_url text,
    bio text,
    headline text,
    created_at timestamptz not null default timezone('utc', now())
);

create table opportunities (
    id uuid primary key default gen_random_uuid(),
    user_id uuid not null references profiles(id) on delete cascade,
    title text not null,
    description text not null,
    category text not null,
    difficulty difficulty_level not null default 'medium',
    estimated_time_hours integer not null default 12,
    estimated_cost numeric(12,2),
    vector_embedding vector(1536),
    created_at timestamptz not null default timezone('utc', now())
);

create index if not exists opportunities_vector_idx
    on opportunities using ivfflat (vector_embedding)
    with (lists = 100);

create index if not exists opportunities_title_idx
    on opportunities (lower(title));

create table community_opportunities (
    id uuid primary key default gen_random_uuid(),
    user_id uuid not null references profiles(id) on delete cascade,
    title text not null,
    description text not null,
    steps jsonb not null default '[]'::jsonb,
    skills jsonb not null default '[]'::jsonb,
    roi numeric,
    difficulty integer,
    embedding vector(768),
    created_at timestamptz not null default timezone('utc', now())
);

create index if not exists community_opp_user_idx on community_opportunities(user_id);

create table playbooks (
    id uuid primary key default gen_random_uuid(),
    opportunity_id uuid not null references opportunities(id) on delete cascade,
    title text not null,
    summary text not null,
    created_at timestamptz not null default timezone('utc', now())
);

create table playbook_steps (
    id uuid primary key default gen_random_uuid(),
    playbook_id uuid not null references playbooks(id) on delete cascade,
    step_number integer not null,
    content text not null,
    created_at timestamptz not null default timezone('utc', now()),
    unique (playbook_id, step_number)
);

create table feedback_logs (
    id uuid primary key default gen_random_uuid(),
    opportunity_id uuid not null references opportunities(id) on delete cascade,
    rating integer not null check (rating between 1 and 5),
    feedback text not null default '',
    created_at timestamptz not null default timezone('utc', now())
);

create table skills (
    id uuid primary key default gen_random_uuid(),
    name text not null unique,
    created_at timestamptz not null default timezone('utc', now())
);

create index if not exists skills_name_idx on skills (lower(name));

create table user_skills (
    id uuid primary key default gen_random_uuid(),
    user_id uuid not null references profiles(id) on delete cascade,
    skill_id uuid not null references skills(id) on delete cascade,
    proficiency integer not null default 3 check (proficiency between 1 and 5),
    created_at timestamptz not null default timezone('utc', now())
);

create table opportunity_skills (
    id uuid primary key default gen_random_uuid(),
    opportunity_id uuid not null references opportunities(id) on delete cascade,
    skill_id uuid not null references skills(id) on delete cascade,
    importance integer not null default 3 check (importance between 1 and 5),
    created_at timestamptz not null default timezone('utc', now())
);

create index if not exists user_skills_user_idx on user_skills(user_id);
create index if not exists opportunity_skills_opp_idx on opportunity_skills(opportunity_id);

create table market_intel_log (
    id uuid primary key default gen_random_uuid(),
    source text not null,
    created integer not null default 0,
    duplicates integer not null default 0,
    logged_at timestamptz not null default timezone('utc', now())
);

create table market_intel_meta (
    opportunity_id uuid primary key references opportunities(id) on delete cascade,
    source text not null,
    tags text[] not null default '{}',
    popularity numeric not null default 0,
    roi numeric,
    created_at timestamptz not null default timezone('utc', now())
);

create index if not exists market_intel_meta_source_idx on market_intel_meta(source);
create index if not exists market_intel_meta_created_idx on market_intel_meta(created_at);

create table products (
    id uuid primary key default gen_random_uuid(),
    name text not null unique,
    description text not null,
    price_cents integer not null,
    "interval" text not null,
    created_at timestamptz not null default timezone('utc', now())
);

create table subscriptions (
    id uuid primary key default gen_random_uuid(),
    user_id uuid not null references profiles(id) on delete cascade,
    product_id uuid not null references products(id) on delete cascade,
    status text not null default 'active',
    renews_at timestamptz,
    created_at timestamptz not null default timezone('utc', now())
);

create table affiliate_links (
    id uuid primary key default gen_random_uuid(),
    opportunity_id uuid not null references opportunities(id) on delete cascade,
    url text not null,
    commission_rate numeric(5,2) not null,
    source text not null,
    created_at timestamptz not null default timezone('utc', now())
);

create table revenue_events (
    id uuid primary key default gen_random_uuid(),
    user_id uuid references profiles(id) on delete set null,
    opportunity_id uuid references opportunities(id) on delete set null,
    amount_cents integer not null,
    type text not null,
    "timestamp" timestamptz not null default timezone('utc', now())
);

create index if not exists subscriptions_user_idx on subscriptions(user_id);
create index if not exists affiliate_links_opp_idx on affiliate_links(opportunity_id);
create index if not exists revenue_user_idx on revenue_events(user_id);

create table opportunity_reviews (
    id uuid primary key default gen_random_uuid(),
    user_id uuid not null references profiles(id) on delete cascade,
    opportunity_id uuid not null references community_opportunities(id) on delete cascade,
    rating integer not null check (rating between 1 and 5),
    comment text,
    created_at timestamptz not null default timezone('utc', now()),
    unique (user_id, opportunity_id)
);

create index if not exists reviews_opp_idx on opportunity_reviews(opportunity_id);

create table followers (
    follower_id uuid not null references profiles(id) on delete cascade,
    following_id uuid not null references profiles(id) on delete cascade,
    created_at timestamptz not null default timezone('utc', now()),
    primary key (follower_id, following_id),
    check (follower_id <> following_id)
);

create index if not exists followers_user_idx on followers(follower_id);

create table agent_jobs (
    id uuid primary key default gen_random_uuid(),
    user_id uuid not null references profiles(id) on delete cascade,
    opportunity_id uuid not null references opportunities(id) on delete cascade,
    status text not null default 'queued',
    progress integer not null default 0,
    log text not null default '',
    created_at timestamptz not null default timezone('utc', now()),
    updated_at timestamptz not null default timezone('utc', now())
);

create table agent_outputs (
    id uuid primary key default gen_random_uuid(),
    job_id uuid not null references agent_jobs(id) on delete cascade,
    step text not null,
    output jsonb not null,
    created_at timestamptz not null default timezone('utc', now())
);

create index if not exists agent_jobs_user_idx on agent_jobs(user_id);
create index if not exists agent_jobs_status_idx on agent_jobs(status);
create index if not exists agent_outputs_job_idx on agent_outputs(job_id);

create function set_updated_at()
returns trigger as $$
begin
  new.updated_at = timezone('utc', now());
  return new;
end;
$$ language plpgsql;

create trigger profiles_set_updated_at
before update on profiles
for each row execute function set_updated_at();

create trigger agent_jobs_set_updated_at
before update on agent_jobs
for each row execute function set_updated_at();

create or replace function search_opportunities_by_embedding(
        p_query vector(1536),
        p_target_user uuid default null,
        p_limit integer default 10
)
returns setof opportunities
language sql
stable
as $$
    select *
    from opportunities
    where vector_embedding is not null
        and (p_target_user is null or user_id = p_target_user)
    order by vector_embedding <-> p_query
    limit p_limit;
$$;
