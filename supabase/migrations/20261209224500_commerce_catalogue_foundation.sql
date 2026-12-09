alter table public.commerce_products
  add column if not exists target_audience text,
  add column if not exists product_url text,
  add column if not exists specifications jsonb not null default '{}'::jsonb,
  add column if not exists variants jsonb not null default '[]'::jsonb,
  add column if not exists acquisition_cost numeric(14,2),
  add column if not exists acquisition_currency text not null default 'ZAR',
  add column if not exists stock_quantity integer,
  add column if not exists notes text;

alter table public.commerce_suppliers
  add column if not exists contact_person text,
  add column if not exists email text,
  add column if not exists telephone text,
  add column if not exists product_categories text[] not null default '{}'::text[],
  add column if not exists payment_terms text,
  add column if not exists certifications text[] not null default '{}'::text[],
  add column if not exists notes text;

alter table public.commerce_supplier_offers
  add column if not exists shipping_cost numeric(14,2),
  add column if not exists quote_valid_until date,
  add column if not exists payment_terms text,
  add column if not exists notes text;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'commerce_products_acquisition_cost_nonnegative'
      and conrelid = 'public.commerce_products'::regclass
  ) then
    alter table public.commerce_products
      add constraint commerce_products_acquisition_cost_nonnegative
      check (acquisition_cost is null or acquisition_cost >= 0);
  end if;

  if not exists (
    select 1 from pg_constraint
    where conname = 'commerce_products_stock_nonnegative'
      and conrelid = 'public.commerce_products'::regclass
  ) then
    alter table public.commerce_products
      add constraint commerce_products_stock_nonnegative
      check (stock_quantity is null or stock_quantity >= 0);
  end if;

  if not exists (
    select 1 from pg_constraint
    where conname = 'commerce_products_acquisition_currency_format'
      and conrelid = 'public.commerce_products'::regclass
  ) then
    alter table public.commerce_products
      add constraint commerce_products_acquisition_currency_format
      check (acquisition_currency ~ '^[A-Z]{3}$');
  end if;

  if not exists (
    select 1 from pg_constraint
    where conname = 'commerce_supplier_offers_shipping_nonnegative'
      and conrelid = 'public.commerce_supplier_offers'::regclass
  ) then
    alter table public.commerce_supplier_offers
      add constraint commerce_supplier_offers_shipping_nonnegative
      check (shipping_cost is null or shipping_cost >= 0);
  end if;
end
$$;

create index if not exists commerce_suppliers_owner_name_idx
  on public.commerce_suppliers (owner_id, name);

create index if not exists commerce_supplier_offers_owner_product_quote_idx
  on public.commerce_supplier_offers (owner_id, product_id, quoted_at desc);
