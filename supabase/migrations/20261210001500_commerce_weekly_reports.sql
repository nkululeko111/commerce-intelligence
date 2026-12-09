create table if not exists public.commerce_research_reports (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  job_id uuid not null unique references public.commerce_research_jobs(id) on delete cascade,
  title text not null,
  report jsonb not null,
  delivery_status text not null default 'pending'
    check (delivery_status in ('pending', 'not_configured', 'sent', 'failed')),
  delivery_error text,
  delivered_at timestamptz,
  created_at timestamptz not null default now(),
  constraint commerce_research_reports_title_length_check
    check (length(title) between 1 and 200),
  constraint commerce_research_reports_object_check
    check (jsonb_typeof(report) = 'object')
);

create index if not exists commerce_research_reports_owner_created_idx
  on public.commerce_research_reports (owner_id, created_at desc);

alter table public.commerce_research_reports enable row level security;

revoke all on public.commerce_research_reports from public, anon;
revoke all on public.commerce_research_reports from authenticated;
grant select on public.commerce_research_reports to authenticated;
grant all on public.commerce_research_reports to service_role;

do $$
begin
  if not exists (
    select 1 from pg_policies
    where schemaname = 'public'
      and tablename = 'commerce_research_reports'
      and policyname = 'commerce_research_reports_owner_select'
  ) then
    create policy commerce_research_reports_owner_select
      on public.commerce_research_reports
      for select using (owner_id = auth.uid());
  end if;
end
$$;
