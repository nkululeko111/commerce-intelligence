-- Conversations for the on-demand commerce assistant.
-- Additive only: existing commerce rows are not changed or deleted.

create table if not exists public.commerce_conversations (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  title text not null default 'New conversation',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.commerce_messages (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  conversation_id uuid not null references public.commerce_conversations(id) on delete cascade,
  role text not null check (role in ('user', 'assistant')),
  content text not null,
  payload jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

alter table public.commerce_products
  add column if not exists selling_package jsonb;

create index if not exists commerce_conversations_owner_updated_idx
  on public.commerce_conversations (owner_id, updated_at desc);

create index if not exists commerce_messages_conversation_created_idx
  on public.commerce_messages (conversation_id, created_at);

alter table public.commerce_conversations enable row level security;
alter table public.commerce_messages enable row level security;

drop policy if exists commerce_conversations_owner_all on public.commerce_conversations;
create policy commerce_conversations_owner_all on public.commerce_conversations
  for all using (owner_id = auth.uid()) with check (owner_id = auth.uid());

drop policy if exists commerce_messages_owner_all on public.commerce_messages;
create policy commerce_messages_owner_all on public.commerce_messages
  for all using (owner_id = auth.uid()) with check (owner_id = auth.uid());

grant select, insert, update, delete on public.commerce_conversations to authenticated;
grant select, insert, update, delete on public.commerce_messages to authenticated;
