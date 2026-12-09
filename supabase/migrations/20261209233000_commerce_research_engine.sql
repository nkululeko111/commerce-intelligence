create table if not exists public.commerce_research_schedules (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null unique references auth.users(id) on delete cascade,
  enabled boolean not null default false,
  timezone text not null default 'Africa/Johannesburg',
  weekly_day smallint not null default 0 check (weekly_day between 0 and 6),
  weekly_time time not null default '06:00',
  next_run_at timestamptz,
  last_run_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.commerce_research_jobs (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  schedule_id uuid references public.commerce_research_schedules(id) on delete set null,
  product_id uuid references public.commerce_products(id) on delete set null,
  research_question text not null,
  geography text not null default 'South Africa',
  status text not null default 'queued'
    check (status in ('queued', 'running', 'retrying', 'succeeded', 'partial', 'failed')),
  attempts smallint not null default 0,
  max_attempts smallint not null default 3,
  available_at timestamptz not null default now(),
  scheduled_for timestamptz,
  worker_id text,
  locked_at timestamptz,
  result_summary text,
  error_message text,
  started_at timestamptz,
  completed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint commerce_research_jobs_attempts_check
    check (attempts >= 0 and max_attempts between 1 and 5 and attempts <= max_attempts),
  constraint commerce_research_jobs_schedule_time_unique
    unique (schedule_id, scheduled_for)
);

alter table public.commerce_research_evidence
  add column if not exists job_id uuid references public.commerce_research_jobs(id) on delete set null,
  add column if not exists research_question text,
  add column if not exists verification_status text not null default 'unverified',
  add column if not exists evidence_type text not null default 'other',
  add column if not exists dedupe_key text,
  add column if not exists metadata jsonb not null default '{}'::jsonb;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'commerce_research_evidence_verification_status_check'
      and conrelid = 'public.commerce_research_evidence'::regclass
  ) then
    alter table public.commerce_research_evidence
      add constraint commerce_research_evidence_verification_status_check
      check (verification_status in ('unverified', 'verified', 'review_required'));
  end if;

  if not exists (
    select 1 from pg_constraint
    where conname = 'commerce_research_evidence_metadata_object_check'
      and conrelid = 'public.commerce_research_evidence'::regclass
  ) then
    alter table public.commerce_research_evidence
      add constraint commerce_research_evidence_metadata_object_check
      check (jsonb_typeof(metadata) = 'object');
  end if;
end
$$;

create table if not exists public.commerce_agent_executions (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  job_id uuid not null references public.commerce_research_jobs(id) on delete cascade,
  agent_name text not null,
  provider text,
  model text,
  status text not null default 'running'
    check (status in ('running', 'succeeded', 'failed')),
  input_tokens integer,
  output_tokens integer,
  error_message text,
  started_at timestamptz not null default now(),
  completed_at timestamptz
);

create index if not exists commerce_research_jobs_worker_queue_idx
  on public.commerce_research_jobs (available_at, created_at)
  where status in ('queued', 'retrying');

create index if not exists commerce_research_jobs_owner_history_idx
  on public.commerce_research_jobs (owner_id, created_at desc);

create index if not exists commerce_agent_executions_owner_history_idx
  on public.commerce_agent_executions (owner_id, started_at desc);

create index if not exists commerce_research_evidence_owner_question_idx
  on public.commerce_research_evidence (owner_id, observed_at desc);

create unique index if not exists commerce_research_evidence_job_finding_uidx
  on public.commerce_research_evidence (job_id, dedupe_key);

alter table public.commerce_research_schedules enable row level security;
alter table public.commerce_research_jobs enable row level security;
alter table public.commerce_agent_executions enable row level security;

do $$
begin
  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'commerce_research_schedules'
      and policyname = 'commerce_research_schedules_owner_all'
  ) then
    create policy commerce_research_schedules_owner_all
      on public.commerce_research_schedules
      for all using (owner_id = auth.uid()) with check (owner_id = auth.uid());
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'commerce_research_jobs'
      and policyname = 'commerce_research_jobs_owner_select'
  ) then
    create policy commerce_research_jobs_owner_select
      on public.commerce_research_jobs
      for select using (owner_id = auth.uid());
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'commerce_research_jobs'
      and policyname = 'commerce_research_jobs_owner_insert'
  ) then
    create policy commerce_research_jobs_owner_insert
      on public.commerce_research_jobs
      for insert with check (
        owner_id = auth.uid()
        and status = 'queued'
        and (
          product_id is null
          or exists (
            select 1 from public.commerce_products
            where id = product_id and owner_id = auth.uid()
          )
        )
        and (
          schedule_id is null
          or exists (
            select 1 from public.commerce_research_schedules
            where id = schedule_id and owner_id = auth.uid()
          )
        )
      );
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'commerce_agent_executions'
      and policyname = 'commerce_agent_executions_owner_select'
  ) then
    create policy commerce_agent_executions_owner_select
      on public.commerce_agent_executions
      for select using (owner_id = auth.uid());
  end if;
end
$$;

create or replace function public.claim_commerce_research_job(p_worker_id text)
returns setof public.commerce_research_jobs
language sql
security definer
set search_path = public, pg_temp
as $$
  with expired as (
    update public.commerce_research_jobs
    set status = 'failed',
        error_message = 'Worker lease expired after the maximum number of attempts.',
        completed_at = now(),
        updated_at = now(),
        locked_at = null,
        worker_id = null
    where status = 'running'
      and locked_at < now() - interval '10 minutes'
      and attempts >= max_attempts
    returning id
  ),
  candidate as (
    select id
    from public.commerce_research_jobs
    where (
        (status in ('queued', 'retrying') and available_at <= now())
        or (status = 'running' and locked_at < now() - interval '10 minutes')
      )
      and attempts < max_attempts
    order by available_at, created_at
    for update skip locked
    limit 1
  )
  update public.commerce_research_jobs as job
  set status = 'running',
      attempts = job.attempts + 1,
      worker_id = p_worker_id,
      locked_at = now(),
      started_at = coalesce(job.started_at, now()),
      updated_at = now()
  from candidate
  where job.id = candidate.id
  returning job.*;
$$;

revoke all on function public.claim_commerce_research_job(text) from public;
grant execute on function public.claim_commerce_research_job(text) to service_role;
