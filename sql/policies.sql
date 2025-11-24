-- Row Level Security policies for OpportunityOS tables

alter table profiles enable row level security;
alter table opportunities enable row level security;
alter table playbooks enable row level security;
alter table playbook_steps enable row level security;
alter table feedback_logs enable row level security;
alter table skills enable row level security;
alter table user_skills enable row level security;
alter table opportunity_skills enable row level security;
alter table market_intel_log enable row level security;
alter table market_intel_meta enable row level security;
alter table products enable row level security;
alter table subscriptions enable row level security;
alter table affiliate_links enable row level security;
alter table revenue_events enable row level security;
alter table agent_jobs enable row level security;
alter table agent_outputs enable row level security;
alter table user_profiles_ext enable row level security;
alter table community_opportunities enable row level security;
alter table opportunity_reviews enable row level security;
alter table followers enable row level security;

-- Service role has unrestricted access (used by backend API).
create policy profiles_service_role
  on profiles
  for all
  using (auth.role() = 'service_role')
  with check (auth.role() = 'service_role');

create policy opportunities_service_role
  on opportunities
  for all
  using (auth.role() = 'service_role')
  with check (auth.role() = 'service_role');

create policy playbooks_service_role
  on playbooks
  for all
  using (auth.role() = 'service_role')
  with check (auth.role() = 'service_role');

create policy playbook_steps_service_role
  on playbook_steps
  for all
  using (auth.role() = 'service_role')
  with check (auth.role() = 'service_role');

create policy feedback_service_role
  on feedback_logs
  for all
  using (auth.role() = 'service_role')
  with check (auth.role() = 'service_role');

create policy skills_service_role
  on skills
  for all
  using (auth.role() = 'service_role')
  with check (auth.role() = 'service_role');

create policy user_skills_service_role
  on user_skills
  for all
  using (auth.role() = 'service_role')
  with check (auth.role() = 'service_role');

create policy opportunity_skills_service_role
  on opportunity_skills
  for all
  using (auth.role() = 'service_role')
  with check (auth.role() = 'service_role');

create policy market_intel_log_service_role
  on market_intel_log
  for all
  using (auth.role() = 'service_role')
  with check (auth.role() = 'service_role');

create policy market_intel_meta_service_role
  on market_intel_meta
  for all
  using (auth.role() = 'service_role')
  with check (auth.role() = 'service_role');

create policy products_service_role
  on products
  for all
  using (auth.role() = 'service_role')
  with check (auth.role() = 'service_role');

create policy subscriptions_service_role
  on subscriptions
  for all
  using (auth.role() = 'service_role')
  with check (auth.role() = 'service_role');

create policy affiliate_links_service_role
  on affiliate_links
  for all
  using (auth.role() = 'service_role')
  with check (auth.role() = 'service_role');

create policy revenue_events_service_role
  on revenue_events
  for all
  using (auth.role() = 'service_role')
  with check (auth.role() = 'service_role');

create policy agent_jobs_service_role
  on agent_jobs
  for all
  using (auth.role() = 'service_role')
  with check (auth.role() = 'service_role');

create policy agent_outputs_service_role
  on agent_outputs
  for all
  using (auth.role() = 'service_role')
  with check (auth.role() = 'service_role');

create policy user_profiles_ext_service_role
  on user_profiles_ext
  for all
  using (auth.role() = 'service_role')
  with check (auth.role() = 'service_role');

create policy community_opportunities_service_role
  on community_opportunities
  for all
  using (auth.role() = 'service_role')
  with check (auth.role() = 'service_role');

create policy opportunity_reviews_service_role
  on opportunity_reviews
  for all
  using (auth.role() = 'service_role')
  with check (auth.role() = 'service_role');

create policy followers_service_role
  on followers
  for all
  using (auth.role() = 'service_role')
  with check (auth.role() = 'service_role');

-- Authenticated users may only interact with their data.
create policy profile_self_access
  on profiles
  for select using (id = auth.uid())
  with check (id = auth.uid());

create policy opportunities_self_access
  on opportunities
  for select using (user_id = auth.uid());

create policy playbooks_self_access
  on playbooks
  for select using (
    exists (
      select 1
      from opportunities o
      where o.id = playbooks.opportunity_id
        and o.user_id = auth.uid()
    )
  );

create policy playbook_steps_self_access
  on playbook_steps
  for select using (
    exists (
      select 1
      from playbooks p
      join opportunities o on o.id = p.opportunity_id
      where p.id = playbook_steps.playbook_id
        and o.user_id = auth.uid()
    )
  );

create policy feedback_self_access
  on feedback_logs
  for select using (
    exists (
      select 1
      from opportunities o
      where o.id = feedback_logs.opportunity_id
        and o.user_id = auth.uid()
    )
  );

create policy skills_public_read
  on skills
  for select using (true);

create policy user_skills_self_access
  on user_skills
  for select using (user_id = auth.uid())
  with check (user_id = auth.uid());

create policy opportunity_skills_self_access
  on opportunity_skills
  for select using (
    exists (
      select 1
      from opportunities o
      where o.id = opportunity_skills.opportunity_id
        and o.user_id = auth.uid()
    )
  );

create policy products_public_read
  on products
  for select using (true);

create policy subscriptions_self_access
  on subscriptions
  for select using (user_id = auth.uid());

create policy affiliate_links_public_read
  on affiliate_links
  for select using (true);

create policy revenue_events_service_only
  on revenue_events
  for insert using (auth.role() = 'service_role')
  with check (auth.role() = 'service_role');

create policy agent_jobs_self_select
  on agent_jobs
  for select using (user_id = auth.uid());

create policy agent_outputs_self_select
  on agent_outputs
  for select using (
    exists (
      select 1
      from agent_jobs j
      where j.id = agent_outputs.job_id
        and j.user_id = auth.uid()
    )
  );

create policy user_profiles_ext_self_select
  on user_profiles_ext
  for select using (user_id = auth.uid());

create policy user_profiles_ext_self_manage
  on user_profiles_ext
  for all
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

create policy community_opportunities_public_read
  on community_opportunities
  for select using (true);

create policy community_opportunities_self_insert
  on community_opportunities
  for insert
  with check (user_id = auth.uid());

create policy community_opportunities_self_update
  on community_opportunities
  for update
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

create policy community_opportunities_self_delete
  on community_opportunities
  for delete
  using (user_id = auth.uid());

create policy opportunity_reviews_public_select
  on opportunity_reviews
  for select using (true);

create policy opportunity_reviews_self_insert
  on opportunity_reviews
  for insert
  with check (user_id = auth.uid());

create policy opportunity_reviews_self_update
  on opportunity_reviews
  for update
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

create policy opportunity_reviews_self_delete
  on opportunity_reviews
  for delete
  using (user_id = auth.uid());

create policy followers_self_select
  on followers
  for select using (follower_id = auth.uid() or following_id = auth.uid());

create policy followers_self_insert
  on followers
  for insert
  with check (follower_id = auth.uid() and follower_id <> following_id);

create policy followers_self_delete
  on followers
  for delete
  using (follower_id = auth.uid());

