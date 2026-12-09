alter table public.commerce_agent_executions
  add column if not exists depends_on_execution_id uuid references public.commerce_agent_executions(id) on delete set null,
  add column if not exists output jsonb not null default '{}'::jsonb,
  add column if not exists source_evidence_ids uuid[] not null default '{}'::uuid[];

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'commerce_agent_executions_output_object_check'
      and conrelid = 'public.commerce_agent_executions'::regclass
  ) then
    alter table public.commerce_agent_executions
      add constraint commerce_agent_executions_output_object_check
      check (jsonb_typeof(output) = 'object');
  end if;
end
$$;

create table if not exists public.commerce_financial_scenarios (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  product_id uuid not null references public.commerce_products(id) on delete cascade,
  supplier_offer_id uuid references public.commerce_supplier_offers(id) on delete set null,
  quote_verification_status text not null default 'estimate'
    check (quote_verification_status in ('verified', 'unverified', 'estimate')),
  inputs jsonb not null,
  scenarios jsonb not null,
  assumptions text[] not null default '{}'::text[],
  calculated_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  constraint commerce_financial_scenarios_inputs_object_check
    check (jsonb_typeof(inputs) = 'object'),
  constraint commerce_financial_scenarios_scenarios_array_check
    check (jsonb_typeof(scenarios) = 'array')
);

create table if not exists public.commerce_opportunity_assessments (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  product_id uuid not null references public.commerce_products(id) on delete cascade,
  financial_scenario_id uuid references public.commerce_financial_scenarios(id) on delete set null,
  source_job_id uuid references public.commerce_research_jobs(id) on delete set null,
  score numeric(5,2) not null check (score between 0 and 100),
  confidence numeric(5,2) not null check (confidence between 0 and 100),
  recommendation text not null
    check (recommendation in (
      'launch_first',
      'investigate_further',
      'prepare_for_upcoming_season',
      'monitor',
      'reject'
    )),
  score_breakdown jsonb not null,
  rationale jsonb not null,
  evidence_ids uuid[] not null default '{}'::uuid[],
  created_at timestamptz not null default now(),
  constraint commerce_opportunity_assessments_breakdown_object_check
    check (jsonb_typeof(score_breakdown) = 'object'),
  constraint commerce_opportunity_assessments_rationale_array_check
    check (jsonb_typeof(rationale) = 'array')
);

create table if not exists public.commerce_verification_reviews (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  evidence_id uuid references public.commerce_research_evidence(id) on delete cascade,
  supplier_offer_id uuid references public.commerce_supplier_offers(id) on delete cascade,
  previous_status text not null,
  new_status text not null,
  review_note text not null,
  reviewed_by uuid not null references auth.users(id),
  reviewed_at timestamptz not null default now(),
  constraint commerce_verification_reviews_one_target_check
    check ((evidence_id is null) <> (supplier_offer_id is null)),
  constraint commerce_verification_reviews_note_length_check
    check (length(review_note) between 1 and 1000)
);

create or replace function public.save_commerce_financial_scenario(
  p_scenario jsonb,
  p_profit_estimate jsonb
)
returns uuid
language plpgsql
security invoker
set search_path = public, pg_temp
as $$
declare
  scenario_id uuid;
  scenario_owner uuid;
  scenario_product uuid;
  offer_id uuid;
  offer_status text;
  offer_valid_until date;
begin
  scenario_owner := (p_scenario ->> 'owner_id')::uuid;
  scenario_product := (p_scenario ->> 'product_id')::uuid;
  offer_id := nullif(p_scenario ->> 'supplier_offer_id', '')::uuid;

  if auth.uid() is null or scenario_owner <> auth.uid() then
    raise exception 'Owner authentication is required.';
  end if;

  if not exists (
    select 1 from public.commerce_products
    where id = scenario_product and owner_id = auth.uid()
  ) then
    raise exception 'Product not found for the authenticated owner.';
  end if;

  if offer_id is not null and not exists (
    select 1 from public.commerce_supplier_offers
    where id = offer_id and owner_id = auth.uid() and product_id = scenario_product
  ) then
    raise exception 'Supplier quote does not belong to this product and owner.';
  end if;
  if offer_id is null and p_scenario ->> 'quote_verification_status' = 'verified' then
    raise exception 'A financial scenario without a linked supplier quote cannot be marked verified.';
  end if;
  if offer_id is not null and p_scenario ->> 'quote_verification_status' = 'verified' then
    select verification_status, quote_valid_until
      into offer_status, offer_valid_until
    from public.commerce_supplier_offers
    where id = offer_id and owner_id = auth.uid() and product_id = scenario_product;
    if offer_status <> 'verified'
      or (offer_valid_until is not null and offer_valid_until < current_date)
      or not exists (
        select 1 from public.commerce_supplier_offers
        where id = offer_id and owner_id = auth.uid() and source_url is not null
      ) then
      raise exception 'Linked supplier quote is not verified, current, and source-backed.';
    end if;
  end if;

  insert into public.commerce_financial_scenarios (
    owner_id,
    product_id,
    supplier_offer_id,
    quote_verification_status,
    inputs,
    scenarios,
    assumptions
  )
  values (
    scenario_owner,
    scenario_product,
    offer_id,
    p_scenario ->> 'quote_verification_status',
    p_scenario -> 'inputs',
    p_scenario -> 'scenarios',
    array(select jsonb_array_elements_text(coalesce(p_scenario -> 'assumptions', '[]'::jsonb)))
  )
  returning id into scenario_id;

  insert into public.commerce_profit_estimates (
    owner_id,
    product_id,
    selling_price_zar,
    supplier_cost_zar,
    inbound_cost_zar,
    packaging_zar,
    fulfilment_zar,
    marketplace_fees_zar,
    other_variable_cost_zar,
    contribution_zar,
    contribution_margin,
    assumptions
  )
  values (
    scenario_owner,
    scenario_product,
    (p_profit_estimate ->> 'selling_price_zar')::numeric,
    (p_profit_estimate ->> 'supplier_cost_zar')::numeric,
    (p_profit_estimate ->> 'inbound_cost_zar')::numeric,
    (p_profit_estimate ->> 'packaging_zar')::numeric,
    (p_profit_estimate ->> 'fulfilment_zar')::numeric,
    (p_profit_estimate ->> 'marketplace_fees_zar')::numeric,
    (p_profit_estimate ->> 'other_variable_cost_zar')::numeric,
    (p_profit_estimate ->> 'contribution_zar')::numeric,
    (p_profit_estimate ->> 'contribution_margin')::numeric,
    p_profit_estimate ->> 'assumptions'
  );

  return scenario_id;
end
$$;

create or replace function public.record_commerce_opportunity_assessment(p_assessment jsonb)
returns uuid
language plpgsql
security invoker
set search_path = public, pg_temp
as $$
declare
  assessment_id uuid;
  assessment_owner uuid;
  assessment_product uuid;
  assessment_scenario uuid;
  assessment_job uuid;
  assessment_evidence uuid[];
begin
  assessment_owner := (p_assessment ->> 'owner_id')::uuid;
  assessment_product := (p_assessment ->> 'product_id')::uuid;
  assessment_scenario := nullif(p_assessment ->> 'financial_scenario_id', '')::uuid;
  assessment_job := nullif(p_assessment ->> 'source_job_id', '')::uuid;
  assessment_evidence := array(
    select jsonb_array_elements_text(coalesce(p_assessment -> 'evidence_ids', '[]'::jsonb))::uuid
  );

  if auth.uid() is null or assessment_owner <> auth.uid() then
    raise exception 'Owner authentication is required.';
  end if;

  if not exists (
    select 1 from public.commerce_products
    where id = assessment_product and owner_id = auth.uid()
  ) then
    raise exception 'Product not found for the authenticated owner.';
  end if;
  if assessment_scenario is not null and not exists (
    select 1 from public.commerce_financial_scenarios
    where id = assessment_scenario
      and owner_id = auth.uid()
      and product_id = assessment_product
  ) then
    raise exception 'Financial scenario does not belong to this product and owner.';
  end if;
  if assessment_job is not null and not exists (
    select 1 from public.commerce_research_jobs
    where id = assessment_job and owner_id = auth.uid()
  ) then
    raise exception 'Research job does not belong to the authenticated owner.';
  end if;
  if exists (
    select 1
    from unnest(assessment_evidence) as selected(id)
    left join public.commerce_research_evidence as evidence
      on evidence.id = selected.id
      and evidence.owner_id = auth.uid()
      and evidence.product_id = assessment_product
    where evidence.id is null
  ) then
    raise exception 'Assessment evidence does not belong to this product and owner.';
  end if;

  insert into public.commerce_opportunity_assessments (
    owner_id,
    product_id,
    financial_scenario_id,
    source_job_id,
    score,
    confidence,
    recommendation,
    score_breakdown,
    rationale,
    evidence_ids
  )
  values (
    assessment_owner,
    assessment_product,
    assessment_scenario,
    assessment_job,
    (p_assessment ->> 'score')::numeric,
    (p_assessment ->> 'confidence')::numeric,
    p_assessment ->> 'recommendation',
    p_assessment -> 'score_breakdown',
    p_assessment -> 'rationale',
    assessment_evidence
  )
  returning id into assessment_id;

  update public.commerce_products
  set opportunity_score = (p_assessment ->> 'score')::numeric,
      confidence_score = (p_assessment ->> 'confidence')::numeric,
      lifecycle_status = case
        when lifecycle_status in ('discovered', 'research_pending', 'research_completed', 'opportunity_scored')
          then 'opportunity_scored'
        else lifecycle_status
      end,
      updated_at = now()
  where id = assessment_product and owner_id = auth.uid();

  return assessment_id;
end
$$;

revoke all on function public.save_commerce_financial_scenario(jsonb, jsonb) from public;
revoke all on function public.record_commerce_opportunity_assessment(jsonb) from public;
grant execute on function public.save_commerce_financial_scenario(jsonb, jsonb) to authenticated;
grant execute on function public.record_commerce_opportunity_assessment(jsonb) to authenticated;

create index if not exists commerce_financial_scenarios_owner_product_history_idx
  on public.commerce_financial_scenarios (owner_id, product_id, calculated_at desc);

create index if not exists commerce_opportunity_assessments_owner_product_history_idx
  on public.commerce_opportunity_assessments (owner_id, product_id, created_at desc);

create index if not exists commerce_agent_executions_job_agent_history_idx
  on public.commerce_agent_executions (job_id, agent_name, started_at desc);

alter table public.commerce_financial_scenarios enable row level security;
alter table public.commerce_opportunity_assessments enable row level security;
alter table public.commerce_verification_reviews enable row level security;

do $$
begin
  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'commerce_financial_scenarios'
      and policyname = 'commerce_financial_scenarios_owner_all'
  ) then
    create policy commerce_financial_scenarios_owner_all
      on public.commerce_financial_scenarios
      for all using (owner_id = auth.uid()) with check (
        owner_id = auth.uid()
        and exists (
          select 1 from public.commerce_products
          where id = product_id and owner_id = auth.uid()
        )
        and (
          supplier_offer_id is null
          or exists (
            select 1 from public.commerce_supplier_offers
            where id = supplier_offer_id and owner_id = auth.uid() and product_id = commerce_financial_scenarios.product_id
          )
        )
      );
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'commerce_opportunity_assessments'
      and policyname = 'commerce_opportunity_assessments_owner_all'
  ) then
    create policy commerce_opportunity_assessments_owner_all
      on public.commerce_opportunity_assessments
      for all using (owner_id = auth.uid()) with check (
        owner_id = auth.uid()
        and exists (
          select 1 from public.commerce_products
          where id = product_id and owner_id = auth.uid()
        )
      );
  end if;
end
$$;

do $$
begin
  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'commerce_verification_reviews'
      and policyname = 'commerce_verification_reviews_owner_select'
  ) then
    create policy commerce_verification_reviews_owner_select
      on public.commerce_verification_reviews
      for select using (owner_id = auth.uid());
  end if;
end
$$;

create or replace function public.review_commerce_research_evidence(
  p_evidence_id uuid,
  p_new_status text,
  p_note text
)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  current_status text;
  source_url text;
  review_id uuid;
begin
  if auth.uid() is null or p_new_status not in ('unverified', 'verified', 'review_required') then
    raise exception 'Authenticated review status is required.';
  end if;
  if length(trim(coalesce(p_note, ''))) < 1 or length(p_note) > 1000 then
    raise exception 'A review note of 1 to 1000 characters is required.';
  end if;

  select evidence.verification_status, evidence.source_url
    into current_status, source_url
  from public.commerce_research_evidence as evidence
  where evidence.id = p_evidence_id and evidence.owner_id = auth.uid()
  for update;
  if not found then
    raise exception 'Research evidence not found for the authenticated owner.';
  end if;
  if p_new_status = 'verified' and nullif(trim(source_url), '') is null then
    raise exception 'Evidence cannot be verified without a source URL.';
  end if;

  update public.commerce_research_evidence
  set verification_status = p_new_status
  where id = p_evidence_id and owner_id = auth.uid();

  insert into public.commerce_verification_reviews (
    owner_id, evidence_id, previous_status, new_status, review_note, reviewed_by
  )
  values (
    auth.uid(), p_evidence_id, current_status, p_new_status, trim(p_note), auth.uid()
  )
  returning id into review_id;
  return review_id;
end
$$;

create or replace function public.review_commerce_supplier_offer(
  p_offer_id uuid,
  p_new_status text,
  p_note text,
  p_source_url text
)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  current_status text;
  source_url text;
  verified_url text;
  review_id uuid;
begin
  if auth.uid() is null or p_new_status not in ('unverified', 'verified', 'review_required') then
    raise exception 'Authenticated review status is required.';
  end if;
  if length(trim(coalesce(p_note, ''))) < 1 or length(p_note) > 1000 then
    raise exception 'A review note of 1 to 1000 characters is required.';
  end if;

  select offer.verification_status, offer.source_url
    into current_status, source_url
  from public.commerce_supplier_offers as offer
  where offer.id = p_offer_id and offer.owner_id = auth.uid()
  for update;
  if not found then
    raise exception 'Supplier quote not found for the authenticated owner.';
  end if;
  if p_source_url is not null and length(p_source_url) > 2000 then
    raise exception 'Supplier source URL exceeds the allowed length.';
  end if;
  verified_url := nullif(trim(coalesce(p_source_url, source_url)), '');
  if p_new_status = 'verified' then
    if verified_url is null then
      raise exception 'A supplier quotation cannot be verified without a source URL.';
    end if;
    if verified_url !~* '^https?://[^/@[:space:]]+([/?#].*)?$' then
      raise exception 'Supplier source must be a public HTTP or HTTPS URL without embedded credentials.';
    end if;
  end if;

  update public.commerce_supplier_offers
  set verification_status = p_new_status,
      source_url = coalesce(nullif(trim(p_source_url), ''), source_url)
  where id = p_offer_id and owner_id = auth.uid();

  insert into public.commerce_verification_reviews (
    owner_id, supplier_offer_id, previous_status, new_status, review_note, reviewed_by
  )
  values (
    auth.uid(), p_offer_id, current_status, p_new_status, trim(p_note), auth.uid()
  )
  returning id into review_id;
  return review_id;
end
$$;

revoke all on function public.review_commerce_research_evidence(uuid, text, text) from public;
revoke all on function public.review_commerce_supplier_offer(uuid, text, text, text) from public;
grant execute on function public.review_commerce_research_evidence(uuid, text, text) to authenticated;
grant execute on function public.review_commerce_supplier_offer(uuid, text, text, text) to authenticated;
