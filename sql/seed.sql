-- Seed data for OpportunityOS
insert into profiles (id, email, name, skills, interests)
values (
    '11111111-1111-1111-1111-111111111111',
    'founder@example.com',
    'Opportunity Founder',
    '{"Product Strategy", "No-Code", "Community"}',
    '{"Future of Work", "Creator Economy"}'
)
on conflict (id) do nothing;

insert into opportunities (
    id,
    user_id,
    title,
    description,
    category,
    difficulty,
    estimated_time_hours,
    estimated_cost,
    vector_embedding
) values (
    '22222222-2222-2222-2222-222222222222',
    '11111111-1111-1111-1111-111111111111',
    'Build a Community-Led Accelerator',
    'Design and launch a lightweight digital accelerator program that helps solopreneurs ship their first offering in four weeks.',
    'Community',
    'medium',
    32,
    1200,
    null
)
on conflict (id) do nothing;

insert into playbooks (id, opportunity_id, title, summary)
values (
    '33333333-3333-3333-3333-333333333333',
    '22222222-2222-2222-2222-222222222222',
    'Community Accelerator Launch Playbook',
    'A tactical launch plan guiding the build, promotion, and iteration of a community-driven accelerator program.'
)
on conflict (id) do nothing;

insert into playbook_steps (id, playbook_id, step_number, content)
values
  (
    '44444444-4444-4444-4444-444444444444',
    '33333333-3333-3333-3333-333333333333',
    1,
    'Interview 5 target members to validate demand and outline the accelerator promise.'
  ),
  (
    '55555555-5555-5555-5555-555555555555',
    '33333333-3333-3333-3333-333333333333',
    2,
    'Design a four-week curriculum with weekly live sessions and accountability check-ins.'
  ),
  (
    '66666666-6666-6666-6666-666666666666',
    '33333333-3333-3333-3333-333333333333',
    3,
    'Launch a waitlist campaign, onboard the first cohort, and collect post-program feedback.'
  )
on conflict (id) do nothing;

insert into feedback_logs (id, opportunity_id, rating, feedback)
values (
    '77777777-7777-7777-7777-777777777777',
    '22222222-2222-2222-2222-222222222222',
    5,
    'Loved the structured weekly cadence and community accountability.'
)
on conflict (id) do nothing;

insert into skills (id, name)
values
  ('88888888-8888-8888-8888-888888888888', 'community building'),
  ('99999999-9999-9999-9999-999999999999', 'program design'),
  ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'no-code automation')
on conflict (id) do nothing;

insert into user_skills (id, user_id, skill_id, proficiency)
values
  ('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', '11111111-1111-1111-1111-111111111111', '88888888-8888-8888-8888-888888888888', 4),
  ('cccccccc-cccc-cccc-cccc-cccccccccccc', '11111111-1111-1111-1111-111111111111', '99999999-9999-9999-9999-999999999999', 3),
  ('dddddddd-dddd-dddd-dddd-dddddddddddd', '11111111-1111-1111-1111-111111111111', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 2)
on conflict (id) do nothing;

insert into opportunity_skills (id, opportunity_id, skill_id, importance)
values
  ('eeeeeeee-eeee-eeee-eeee-eeeeeeeeeeee', '22222222-2222-2222-2222-222222222222', '88888888-8888-8888-8888-888888888888', 5),
  ('ffffffff-ffff-ffff-ffff-ffffffffffff', '22222222-2222-2222-2222-222222222222', '99999999-9999-9999-9999-999999999999', 4),
  ('abababab-abab-abab-abab-abababababab', '22222222-2222-2222-2222-222222222222', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 3)
on conflict (id) do nothing;

insert into products (id, name, description, price_cents, "interval")
values
  ('eeee1111-2222-3333-4444-555566667777', 'Pro Monthly', 'Unlock all premium automations, advanced analytics, and revenue tooling on a monthly cadence.', 1200, 'monthly'),
  ('ffff1111-2222-3333-4444-555566667777', 'Pro Yearly', 'Yearly plan with two months free, including all Pro features and priority support.', 10000, 'yearly')
on conflict (id) do nothing;
