create table if not exists public.commerce_product_pages (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  product_id uuid not null unique references public.commerce_products(id) on delete cascade,
  slug text not null unique,
  is_published boolean not null default false,
  published_content jsonb not null default '{}'::jsonb,
  public_access_url text,
  public_access_checked_at timestamptz,
  content_rights_confirmed_at timestamptz,
  image_rights_confirmed_at timestamptz,
  published_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint commerce_product_pages_slug_format
    check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*-[a-f0-9]{8}$'),
  constraint commerce_product_pages_content_object
    check (jsonb_typeof(published_content) = 'object')
);

alter table public.commerce_product_pages
  add column if not exists published_content jsonb not null default '{}'::jsonb,
  add column if not exists public_access_url text,
  add column if not exists public_access_checked_at timestamptz;

create table if not exists public.commerce_amazon_listing_submissions (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  product_id uuid not null unique references public.commerce_products(id) on delete cascade,
  product_page_id uuid not null references public.commerce_product_pages(id) on delete cascade,
  status text not null default 'prepared'
    check (status in ('prepared', 'submitted', 'approved', 'rejected')),
  seller_central_reference text,
  submission_note text,
  decision_note text,
  submitted_at timestamptz,
  decided_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.commerce_amazon_listing_events (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  submission_id uuid not null references public.commerce_amazon_listing_submissions(id) on delete cascade,
  previous_status text,
  new_status text not null
    check (new_status in ('prepared', 'submitted', 'approved', 'rejected')),
  note text not null,
  seller_central_reference text,
  created_at timestamptz not null default now(),
  constraint commerce_amazon_listing_events_note_length
    check (length(note) between 1 and 1000)
);

create table if not exists public.commerce_retail_price_observations (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  product_id uuid not null references public.commerce_products(id) on delete cascade,
  retailer_name text not null,
  source_url text not null,
  currency text not null,
  price numeric(14,2) not null check (price > 0),
  availability text,
  observed_at timestamptz not null default now(),
  verification_status text not null default 'unverified'
    check (verification_status in ('unverified', 'verified', 'review_required')),
  product_match_confirmed boolean not null default false,
  verified_by uuid references auth.users(id),
  verified_at timestamptz,
  review_note text,
  created_at timestamptz not null default now(),
  constraint commerce_retail_price_currency_format check (currency ~ '^[A-Z]{3}$'),
  constraint commerce_retail_price_source_url
    check (source_url ~* '^https?://[^/@[:space:]]+([/?#].*)?$')
);

create table if not exists public.commerce_retail_price_reviews (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  observation_id uuid not null references public.commerce_retail_price_observations(id) on delete cascade,
  previous_status text not null,
  new_status text not null
    check (new_status in ('unverified', 'verified', 'review_required')),
  product_match_confirmed boolean not null default false,
  review_note text not null,
  reviewed_by uuid not null references auth.users(id),
  reviewed_at timestamptz not null default now(),
  constraint commerce_retail_price_reviews_note_length
    check (length(review_note) between 1 and 1000)
);

create table if not exists public.commerce_supplier_qualification_reviews (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  supplier_id uuid not null references public.commerce_suppliers(id) on delete cascade,
  source_url text not null,
  identity_confirmed boolean not null,
  contact_confirmed boolean not null,
  product_capability_confirmed boolean not null,
  certifications_reviewed boolean not null,
  payment_terms_reviewed boolean not null,
  result text not null check (result in ('qualified', 'review_required')),
  review_note text not null,
  reviewed_by uuid not null references auth.users(id),
  reviewed_at timestamptz not null default now(),
  constraint commerce_supplier_qualification_source_url
    check (source_url ~* '^https?://[^/@[:space:]]+([/?#].*)?$'),
  constraint commerce_supplier_qualification_note_length
    check (length(review_note) between 1 and 1000)
);

create index if not exists commerce_product_pages_owner_product_idx
  on public.commerce_product_pages (owner_id, product_id);
create index if not exists commerce_amazon_listing_owner_product_idx
  on public.commerce_amazon_listing_submissions (owner_id, product_id, updated_at desc);
create index if not exists commerce_amazon_listing_events_submission_idx
  on public.commerce_amazon_listing_events (submission_id, created_at desc);
create index if not exists commerce_retail_price_owner_product_history_idx
  on public.commerce_retail_price_observations (owner_id, product_id, observed_at desc);
create index if not exists commerce_supplier_qualification_history_idx
  on public.commerce_supplier_qualification_reviews (owner_id, supplier_id, reviewed_at desc);

alter table public.commerce_product_pages enable row level security;
alter table public.commerce_amazon_listing_submissions enable row level security;
alter table public.commerce_amazon_listing_events enable row level security;
alter table public.commerce_retail_price_observations enable row level security;
alter table public.commerce_retail_price_reviews enable row level security;
alter table public.commerce_supplier_qualification_reviews enable row level security;

do $$
begin
  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'commerce_product_pages'
      and policyname = 'commerce_product_pages_owner_select'
  ) then
    create policy commerce_product_pages_owner_select
      on public.commerce_product_pages for select using (owner_id = auth.uid());
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'commerce_amazon_listing_submissions'
      and policyname = 'commerce_amazon_listing_submissions_owner_select'
  ) then
    create policy commerce_amazon_listing_submissions_owner_select
      on public.commerce_amazon_listing_submissions for select using (owner_id = auth.uid());
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'commerce_amazon_listing_events'
      and policyname = 'commerce_amazon_listing_events_owner_select'
  ) then
    create policy commerce_amazon_listing_events_owner_select
      on public.commerce_amazon_listing_events for select using (owner_id = auth.uid());
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'commerce_retail_price_observations'
      and policyname = 'commerce_retail_price_observations_owner_select'
  ) then
    create policy commerce_retail_price_observations_owner_select
      on public.commerce_retail_price_observations for select using (owner_id = auth.uid());
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'commerce_retail_price_observations'
      and policyname = 'commerce_retail_price_observations_owner_insert'
  ) then
    create policy commerce_retail_price_observations_owner_insert
      on public.commerce_retail_price_observations for insert with check (
        owner_id = auth.uid()
        and verification_status = 'unverified'
        and verified_by is null
        and verified_at is null
        and exists (
          select 1 from public.commerce_products
          where id = product_id and owner_id = auth.uid()
        )
      );
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'commerce_retail_price_reviews'
      and policyname = 'commerce_retail_price_reviews_owner_select'
  ) then
    create policy commerce_retail_price_reviews_owner_select
      on public.commerce_retail_price_reviews for select using (owner_id = auth.uid());
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'commerce_supplier_qualification_reviews'
      and policyname = 'commerce_supplier_qualification_reviews_owner_select'
  ) then
    create policy commerce_supplier_qualification_reviews_owner_select
      on public.commerce_supplier_qualification_reviews for select using (owner_id = auth.uid());
  end if;
end
$$;

create or replace function public.get_public_commerce_product_page(p_slug text)
returns jsonb
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select page.published_content || jsonb_build_object('publishedAt', page.published_at)
  from public.commerce_product_pages as page
  join public.commerce_products as product
    on product.id = page.product_id and product.owner_id = page.owner_id
  where page.slug = p_slug
    and page.is_published
    and page.content_rights_confirmed_at is not null
    and page.image_rights_confirmed_at is not null
    and product.image_rights_status = 'authorized'
    and product.image_url is not null
    and product.description is not null
    and length(trim(product.description)) > 0
    and product.category is not null
    and product.selling_price_zar > 0
    and jsonb_typeof(product.specifications) = 'object'
    and product.specifications <> '{}'::jsonb
  limit 1
$$;

create or replace function public.publish_commerce_product_page(
  p_product_id uuid,
  p_slug text,
  p_publish boolean,
  p_content_rights_confirmed boolean,
  p_image_rights_confirmed boolean
)
returns text
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  page_slug text;
  product_record public.commerce_products%rowtype;
begin
  if auth.uid() is null then
    raise exception 'Owner authentication is required.';
  end if;
  select * into product_record
  from public.commerce_products
  where id = p_product_id and owner_id = auth.uid()
  for update;
  if not found then
    raise exception 'Product not found for the authenticated owner.';
  end if;

  select slug into page_slug
  from public.commerce_product_pages
  where product_id = p_product_id and owner_id = auth.uid()
  for update;

  if p_publish then
    if p_content_rights_confirmed is not true or p_image_rights_confirmed is not true then
      raise exception 'Content and image publishing rights must be confirmed.';
    end if;
    if nullif(trim(product_record.description), '') is null
      or nullif(trim(product_record.category), '') is null
      or product_record.selling_price_zar is null
      or product_record.selling_price_zar <= 0
      or nullif(trim(product_record.image_url), '') is null
      or product_record.image_url !~* '^https?://[^/@[:space:]]+([/?#].*)?$'
      or product_record.image_rights_status is distinct from 'authorized'
      or nullif(trim(product_record.image_source_url), '') is null
      or product_record.image_source_url !~* '^https?://[^/@[:space:]]+([/?#].*)?$'
      or nullif(trim(product_record.image_source_name), '') is null
      or jsonb_typeof(product_record.specifications) is distinct from 'object'
      or product_record.specifications = '{}'::jsonb
      or jsonb_typeof(product_record.variants) is distinct from 'array' then
      raise exception 'Product page is incomplete or image provenance is not authorized.';
    end if;
    if page_slug is null then
      if coalesce(p_slug, '') !~ '^[a-z0-9]+(-[a-z0-9]+)*-[a-f0-9]{8}$' then
        raise exception 'A valid permanent page slug is required.';
      end if;
      page_slug := p_slug;
      insert into public.commerce_product_pages (
        owner_id, product_id, slug, is_published, published_content,
        content_rights_confirmed_at, image_rights_confirmed_at, published_at
      )
      values (
        auth.uid(), p_product_id, page_slug, true,
        jsonb_build_object(
          'name', product_record.name,
          'description', product_record.description,
          'category', product_record.category,
          'market', product_record.market,
          'targetAudience', product_record.target_audience,
          'specifications', product_record.specifications,
          'variants', product_record.variants,
          'sellingPriceZar', product_record.selling_price_zar,
          'imageUrl', product_record.image_url
        ),
        now(), now(), now()
      );
    else
      update public.commerce_product_pages
      set is_published = true,
          published_content = jsonb_build_object(
            'name', product_record.name,
            'description', product_record.description,
            'category', product_record.category,
            'market', product_record.market,
            'targetAudience', product_record.target_audience,
            'specifications', product_record.specifications,
            'variants', product_record.variants,
            'sellingPriceZar', product_record.selling_price_zar,
            'imageUrl', product_record.image_url
          ),
          content_rights_confirmed_at = now(),
          image_rights_confirmed_at = now(),
          public_access_url = null,
          public_access_checked_at = null,
          published_at = now(),
          updated_at = now()
      where product_id = p_product_id and owner_id = auth.uid();
    end if;
  else
    if page_slug is null then
      raise exception 'Product page has not been prepared.';
    end if;
    update public.commerce_product_pages
    set is_published = false, updated_at = now()
    where product_id = p_product_id and owner_id = auth.uid();
  end if;
  return page_slug;
end
$$;

create or replace function public.record_commerce_product_page_access_check(
  p_product_id uuid,
  p_public_url text
)
returns timestamptz
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  checked_at timestamptz := now();
  page_slug text;
begin
  if auth.uid() is null then
    raise exception 'Owner authentication is required.';
  end if;
  select slug into page_slug
  from public.commerce_product_pages
  where product_id = p_product_id and owner_id = auth.uid() and is_published
  for update;
  if not found then
    raise exception 'Published product page not found for the authenticated owner.';
  end if;
  if p_public_url is null
    or p_public_url !~* ('^https://[^/@[:space:]]+/p/' || page_slug || '$') then
    raise exception 'The public page URL does not match the published product slug.';
  end if;
  update public.commerce_product_pages
  set public_access_url = p_public_url,
      public_access_checked_at = checked_at,
      updated_at = checked_at
  where product_id = p_product_id and owner_id = auth.uid();
  return checked_at;
end
$$;

create or replace function public.transition_commerce_amazon_listing(
  p_product_id uuid,
  p_action text,
  p_reference text,
  p_note text,
  p_public_url text
)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  submission public.commerce_amazon_listing_submissions%rowtype;
  page public.commerce_product_pages%rowtype;
  previous_status text;
  event_note text;
begin
  if auth.uid() is null or p_action is null
    or p_action not in ('prepared', 'submitted', 'approved', 'rejected') then
    raise exception 'Authenticated owner and a valid listing action are required.';
  end if;
  if length(coalesce(p_reference, '')) > 240 or length(coalesce(p_note, '')) > 1000 then
    raise exception 'Listing reference or note exceeds the allowed length.';
  end if;

  select * into page
  from public.commerce_product_pages
  where product_id = p_product_id and owner_id = auth.uid() and is_published
  for update;
  if not found then
    raise exception 'Publish the public product page before preparing an Amazon listing.';
  end if;
  if p_action = 'prepared' and not exists (
    select 1
    from public.commerce_approval_requests as approval
    where approval.owner_id = auth.uid()
      and approval.product_id = p_product_id
      and approval.action_type = 'publish_listing'
      and approval.status = 'approved'
      and approval.decided_at >= page.published_at
  ) then
    raise exception 'An owner-approved publish_listing approval is required before preparing the Amazon submission.';
  end if;
  if p_action = 'prepared' and (
    page.public_access_checked_at is null
    or page.public_access_checked_at > now()
    or page.public_access_checked_at < now() - interval '24 hours'
    or page.public_access_url is null
    or p_public_url is null
    or page.public_access_url is distinct from p_public_url
  ) then
    raise exception 'Confirm that the public product page is reachable before preparing the Amazon submission.';
  end if;
  if page.content_rights_confirmed_at is null
    or page.image_rights_confirmed_at is null
    or nullif(trim(page.published_content ->> 'name'), '') is null
    or nullif(trim(page.published_content ->> 'description'), '') is null
    or nullif(trim(page.published_content ->> 'category'), '') is null
    or nullif(trim(page.published_content ->> 'imageUrl'), '') is null
    or coalesce((page.published_content ->> 'sellingPriceZar')::numeric, 0) <= 0
    or jsonb_typeof(page.published_content -> 'specifications') <> 'object'
    or page.published_content -> 'specifications' = '{}'::jsonb
    or jsonb_typeof(page.published_content -> 'variants') <> 'array' then
    raise exception 'The published page is incomplete for Seller Central URL-based listing generation.';
  end if;

  select * into submission
  from public.commerce_amazon_listing_submissions
  where product_id = p_product_id and owner_id = auth.uid()
  for update;
  previous_status := case when found then submission.status else null end;

  if p_action = 'prepared' then
    if found and submission.status in ('submitted', 'approved') then
      raise exception 'A submitted or approved listing cannot be prepared again.';
    end if;
    if found then
      update public.commerce_amazon_listing_submissions
      set status = 'prepared', product_page_id = page.id, updated_at = now(),
          decision_note = null, decided_at = null, submission_note = null
      where id = submission.id
      returning * into submission;
    else
      insert into public.commerce_amazon_listing_submissions (
        owner_id, product_id, product_page_id, status
      )
      values (auth.uid(), p_product_id, page.id, 'prepared')
      returning * into submission;
    end if;
    event_note := coalesce(nullif(trim(p_note), ''), 'Product page prepared for Seller Central URL-based listing generation.');
  elsif p_action = 'submitted' then
    if not found or submission.status <> 'prepared' then
      raise exception 'Prepare the listing before recording Seller Central submission.';
    end if;
    update public.commerce_amazon_listing_submissions
    set status = 'submitted',
        seller_central_reference = nullif(trim(p_reference), ''),
        submission_note = nullif(trim(p_note), ''),
        submitted_at = now(),
        updated_at = now()
    where id = submission.id
    returning * into submission;
    event_note := coalesce(nullif(trim(p_note), ''), 'Owner recorded submission in Seller Central.');
  else
    if not found or submission.status <> 'submitted' then
      raise exception 'Only a submitted Seller Central listing can be approved or rejected.';
    end if;
    if length(trim(coalesce(p_note, ''))) = 0 then
      raise exception 'A decision note is required for approval or rejection.';
    end if;
    update public.commerce_amazon_listing_submissions
    set status = p_action,
        decision_note = trim(p_note),
        decided_at = now(),
        updated_at = now()
    where id = submission.id
    returning * into submission;
    event_note := trim(p_note);
  end if;

  insert into public.commerce_amazon_listing_events (
    owner_id, submission_id, previous_status, new_status, note, seller_central_reference
  )
  values (
    auth.uid(), submission.id, previous_status,
    p_action, event_note, nullif(trim(p_reference), '')
  );
  return submission.id;
end
$$;

create or replace function public.review_commerce_retail_price_observation(
  p_observation_id uuid,
  p_new_status text,
  p_product_match_confirmed boolean,
  p_note text
)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  observation public.commerce_retail_price_observations%rowtype;
  review_id uuid;
begin
  if auth.uid() is null or p_new_status is null
    or p_new_status not in ('unverified', 'verified', 'review_required') then
    raise exception 'Authenticated review status is required.';
  end if;
  if length(trim(coalesce(p_note, ''))) < 1 or length(p_note) > 1000 then
    raise exception 'A review note of 1 to 1000 characters is required.';
  end if;
  select * into observation
  from public.commerce_retail_price_observations
  where id = p_observation_id and owner_id = auth.uid()
  for update;
  if not found then
    raise exception 'Retail price observation not found for the authenticated owner.';
  end if;
  if p_new_status = 'verified' and (
    p_product_match_confirmed is not true
    or observation.source_url !~* '^https?://[^/@[:space:]]+([/?#].*)?$'
  ) then
    raise exception 'Verification requires a public source URL and owner confirmation of the product match.';
  end if;

  update public.commerce_retail_price_observations
  set verification_status = p_new_status,
      product_match_confirmed = coalesce(p_product_match_confirmed, false),
      verified_by = case when p_new_status = 'verified' then auth.uid() else null end,
      verified_at = case when p_new_status = 'verified' then now() else null end,
      review_note = trim(p_note)
  where id = p_observation_id and owner_id = auth.uid();

  insert into public.commerce_retail_price_reviews (
    owner_id, observation_id, previous_status, new_status,
    product_match_confirmed, review_note, reviewed_by
  )
  values (
    auth.uid(), p_observation_id, observation.verification_status, p_new_status,
    coalesce(p_product_match_confirmed, false), trim(p_note), auth.uid()
  )
  returning id into review_id;
  return review_id;
end
$$;

create or replace function public.record_commerce_supplier_qualification(
  p_supplier_id uuid,
  p_source_url text,
  p_identity_confirmed boolean,
  p_contact_confirmed boolean,
  p_product_capability_confirmed boolean,
  p_certifications_reviewed boolean,
  p_payment_terms_reviewed boolean,
  p_note text
)
returns text
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  qualification_result text;
begin
  if auth.uid() is null then
    raise exception 'Owner authentication is required.';
  end if;
  if p_source_url is null
    or length(trim(coalesce(p_source_url, ''))) > 2000
    or p_source_url !~* '^https?://[^/@[:space:]]+([/?#].*)?$'
    or length(trim(coalesce(p_note, ''))) < 1
    or length(p_note) > 1000 then
    raise exception 'Qualification requires a public source URL and a review note.';
  end if;
  perform 1 from public.commerce_suppliers
  where id = p_supplier_id and owner_id = auth.uid()
  for update;
  if not found then
    raise exception 'Supplier not found for the authenticated owner.';
  end if;

  qualification_result := case
    when p_identity_confirmed
      and p_contact_confirmed
      and p_product_capability_confirmed
      and p_certifications_reviewed
      and p_payment_terms_reviewed then 'qualified'
    else 'review_required'
  end;
  update public.commerce_suppliers
  set reliability_status = qualification_result
  where id = p_supplier_id and owner_id = auth.uid();

  insert into public.commerce_supplier_qualification_reviews (
    owner_id, supplier_id, source_url, identity_confirmed, contact_confirmed,
    product_capability_confirmed, certifications_reviewed, payment_terms_reviewed,
    result, review_note, reviewed_by
  )
  values (
    auth.uid(), p_supplier_id, trim(p_source_url), coalesce(p_identity_confirmed, false),
    coalesce(p_contact_confirmed, false), coalesce(p_product_capability_confirmed, false),
    coalesce(p_certifications_reviewed, false), coalesce(p_payment_terms_reviewed, false),
    qualification_result, trim(p_note), auth.uid()
  );
  return qualification_result;
end
$$;

revoke all on function public.get_public_commerce_product_page(text) from public;
grant execute on function public.get_public_commerce_product_page(text) to anon, authenticated;
revoke all on function public.publish_commerce_product_page(uuid, text, boolean, boolean, boolean) from public;
grant execute on function public.publish_commerce_product_page(uuid, text, boolean, boolean, boolean) to authenticated;
revoke all on function public.record_commerce_product_page_access_check(uuid, text) from public;
grant execute on function public.record_commerce_product_page_access_check(uuid, text) to authenticated;
revoke all on function public.transition_commerce_amazon_listing(uuid, text, text, text, text) from public;
grant execute on function public.transition_commerce_amazon_listing(uuid, text, text, text, text) to authenticated;
revoke all on function public.review_commerce_retail_price_observation(uuid, text, boolean, text) from public;
grant execute on function public.review_commerce_retail_price_observation(uuid, text, boolean, text) to authenticated;
revoke all on function public.record_commerce_supplier_qualification(uuid, text, boolean, boolean, boolean, boolean, boolean, text) from public;
grant execute on function public.record_commerce_supplier_qualification(uuid, text, boolean, boolean, boolean, boolean, boolean, text) to authenticated;
