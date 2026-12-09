alter table public.commerce_products
  add column if not exists is_favorite boolean not null default false,
  add column if not exists image_source_url text,
  add column if not exists image_source_name text,
  add column if not exists image_rights_status text not null default 'unverified'
    check (image_rights_status in ('unverified', 'authorized', 'rejected', 'review_required')),
  add column if not exists image_acquired_at timestamptz;

create index if not exists commerce_products_owner_favorites_idx
  on public.commerce_products (owner_id, is_favorite)
  where is_favorite = true;

create index if not exists commerce_products_owner_category_idx
  on public.commerce_products (owner_id, category);
