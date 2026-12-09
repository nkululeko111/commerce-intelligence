create table if not exists public.commerce_research_provider_cache (
  owner_id uuid not null references auth.users(id) on delete cascade,
  cache_key text not null,
  provider text not null check (provider in ('tavily', 'searxng')),
  payload jsonb not null,
  expires_at timestamptz not null,
  created_at timestamptz not null default now(),
  primary key (owner_id, cache_key),
  constraint commerce_research_provider_cache_key_length_check
    check (length(cache_key) = 64),
  constraint commerce_research_provider_cache_payload_object_check
    check (jsonb_typeof(payload) = 'object')
);

create index if not exists commerce_research_provider_cache_expiration_idx
  on public.commerce_research_provider_cache (expires_at);

alter table public.commerce_research_provider_cache enable row level security;

revoke all on public.commerce_research_provider_cache from public, anon, authenticated;
grant all on public.commerce_research_provider_cache to service_role;
