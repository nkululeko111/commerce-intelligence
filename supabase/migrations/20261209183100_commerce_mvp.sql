create extension if not exists pgcrypto;

create table if not exists public.commerce_products (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  name text not null,
  description text,
  category text,
  market text not null default 'South Africa',
  source_url text,
  image_url text,
  lifecycle_status text not null default 'discovered'
    check (lifecycle_status in ('discovered','research_pending','research_completed','opportunity_scored','viable','not_viable','watchlist','awaiting_approval','sourcing','inventory_received','listing_prepared','published','rejected')),
  opportunity_score numeric(5,2),
  confidence_score numeric(5,2),
  selling_price_zar numeric(14,2),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.commerce_research_evidence (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  product_id uuid references public.commerce_products(id) on delete cascade,
  source_name text not null,
  source_url text,
  source_type text not null default 'unverified',
  geography text,
  observation text not null,
  confidence numeric(5,2),
  observed_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);

create table if not exists public.commerce_suppliers (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  name text not null,
  country text,
  website text,
  contact text,
  reliability_status text not null default 'unverified',
  created_at timestamptz not null default now()
);

create table if not exists public.commerce_supplier_offers (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  supplier_id uuid not null references public.commerce_suppliers(id) on delete cascade,
  product_id uuid not null references public.commerce_products(id) on delete cascade,
  currency text not null default 'ZAR',
  unit_price numeric(14,2) not null,
  minimum_order_quantity integer,
  lead_time_days integer,
  quoted_at timestamptz not null default now(),
  source_url text,
  verification_status text not null default 'unverified'
);

create table if not exists public.commerce_profit_estimates (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  product_id uuid not null references public.commerce_products(id) on delete cascade,
  selling_price_zar numeric(14,2) not null,
  supplier_cost_zar numeric(14,2) not null default 0,
  inbound_cost_zar numeric(14,2) not null default 0,
  packaging_zar numeric(14,2) not null default 0,
  fulfilment_zar numeric(14,2) not null default 0,
  marketplace_fees_zar numeric(14,2) not null default 0,
  other_variable_cost_zar numeric(14,2) not null default 0,
  contribution_zar numeric(14,2) not null default 0,
  contribution_margin numeric(7,4) not null default 0,
  assumptions text,
  calculated_at timestamptz not null default now()
);

create table if not exists public.commerce_seasonal_events (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  name text not null,
  geography text not null default 'South Africa',
  event_start date not null,
  research_start date,
  sourcing_start date,
  selling_start date,
  priority text not null default 'medium'
    check (priority in ('low','medium','high','very_high')),
  notes text,
  created_at timestamptz not null default now()
);

create table if not exists public.commerce_approval_requests (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  action_type text not null,
  product_id uuid references public.commerce_products(id) on delete set null,
  title text not null,
  summary text,
  status text not null default 'pending'
    check (status in ('pending','approved','rejected','cancelled')),
  decision_notes text,
  decided_by uuid references auth.users(id),
  decided_at timestamptz,
  created_at timestamptz not null default now()
);

alter table public.commerce_products enable row level security;
alter table public.commerce_research_evidence enable row level security;
alter table public.commerce_suppliers enable row level security;
alter table public.commerce_supplier_offers enable row level security;
alter table public.commerce_profit_estimates enable row level security;
alter table public.commerce_seasonal_events enable row level security;
alter table public.commerce_approval_requests enable row level security;

create policy commerce_products_owner_all on public.commerce_products
  for all using (owner_id = auth.uid()) with check (owner_id = auth.uid());
create policy commerce_evidence_owner_all on public.commerce_research_evidence
  for all using (owner_id = auth.uid()) with check (owner_id = auth.uid());
create policy commerce_suppliers_owner_all on public.commerce_suppliers
  for all using (owner_id = auth.uid()) with check (owner_id = auth.uid());
create policy commerce_offers_owner_all on public.commerce_supplier_offers
  for all using (owner_id = auth.uid()) with check (owner_id = auth.uid());
create policy commerce_profit_owner_all on public.commerce_profit_estimates
  for all using (owner_id = auth.uid()) with check (owner_id = auth.uid());
create policy commerce_seasonal_owner_all on public.commerce_seasonal_events
  for all using (owner_id = auth.uid()) with check (owner_id = auth.uid());
create policy commerce_approvals_owner_all on public.commerce_approval_requests
  for all using (owner_id = auth.uid()) with check (owner_id = auth.uid());
