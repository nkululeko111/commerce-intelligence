import { NextResponse } from 'next/server';
import { isMissingSchemaColumn } from '@/lib/commerce-schema';
import {
  packageToMarkdown,
  type AssistantAction,
  type CommerceOpportunity,
} from '@/lib/commerce-intelligence/assistant';
import { assistantReadiness, runAssistantTurn } from '@/lib/commerce-intelligence/assistant-run';
import { createServerSupabaseClient } from '@/lib/supabase/server';

export const maxDuration = 60;
export const dynamic = 'force-dynamic';

const ACTIONS = new Set<AssistantAction>([
  'find_cheaper',
  'compare_suppliers',
  'develop',
  'bundle',
  'listing',
  'open',
]);

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

async function requireUser() {
  const supabase = await createServerSupabaseClient();
  if (!supabase) return { supabase: null, user: null, error: 'Supabase is not configured.' };
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { supabase, user: null, error: 'Authentication required.' };
  return { supabase, user, error: null };
}

function schemaWarning(error: { message?: string; code?: string } | null) {
  if (!error) return null;
  if (isMissingSchemaColumn(error) || error.code === '42P01' || error.code === 'PGRST205') {
    return 'Apply supabase/migrations/20261228140000_commerce_assistant.sql in the Commerce Intelligence Supabase project. Existing data was not changed.';
  }
  return null;
}

export async function GET(request: Request) {
  const auth = await requireUser();
  if (!auth.supabase || !auth.user) {
    return NextResponse.json({ error: auth.error }, { status: auth.supabase ? 401 : 503 });
  }
  const conversationId = new URL(request.url).searchParams.get('conversationId');
  if (conversationId) {
    const [{ data: conversation, error: conversationError }, { data: messages, error: messageError }] =
      await Promise.all([
        auth.supabase
          .from('commerce_conversations')
          .select('id,title,updated_at')
          .eq('id', conversationId)
          .eq('owner_id', auth.user.id)
          .maybeSingle(),
        auth.supabase
          .from('commerce_messages')
          .select('id,role,content,payload,created_at')
          .eq('conversation_id', conversationId)
          .eq('owner_id', auth.user.id)
          .order('created_at', { ascending: true })
          .limit(80),
      ]);
    const error = conversationError || messageError;
    if (error) {
      return NextResponse.json(
        { error: schemaWarning(error) || 'The conversation could not be loaded.' },
        { status: 503 },
      );
    }
    if (!conversation) return NextResponse.json({ error: 'Conversation not found.' }, { status: 404 });
    return NextResponse.json({ conversation, messages: messages ?? [] });
  }

  const [{ data: conversations, error: conversationError }, productResult] = await Promise.all([
    auth.supabase
      .from('commerce_conversations')
      .select('id,title,updated_at')
      .eq('owner_id', auth.user.id)
      .order('updated_at', { ascending: false })
      .limit(40),
    auth.supabase
      .from('commerce_products')
      .select('id,name,category,image_url,selling_price_zar,selling_package,updated_at')
      .eq('owner_id', auth.user.id)
      .eq('is_favorite', true)
      .order('updated_at', { ascending: false })
      .limit(40),
  ]);
  let products = productResult.data;
  let productError = productResult.error;
  if (productError && isMissingSchemaColumn(productError)) {
    const fallback = await auth.supabase
      .from('commerce_products')
      .select('id,name,category,image_url,selling_price_zar,updated_at')
      .eq('owner_id', auth.user.id)
      .eq('is_favorite', true)
      .order('updated_at', { ascending: false })
      .limit(40);
    products = (fallback.data ?? []).map((row) => ({ ...row, selling_package: null }));
    productError = fallback.error;
  }
  return NextResponse.json({
    conversations: conversations ?? [],
    products: products ?? [],
    readiness: assistantReadiness(),
    warning: schemaWarning(conversationError) || schemaWarning(productError),
  });
}

export async function POST(request: Request) {
  const auth = await requireUser();
  if (!auth.supabase || !auth.user) {
    return NextResponse.json({ error: auth.error }, { status: auth.supabase ? 401 : 503 });
  }
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Request must contain valid JSON.' }, { status: 400 });
  }
  if (!isRecord(body)) return NextResponse.json({ error: 'Request is invalid.' }, { status: 400 });

  if (body.type === 'save') {
    return saveProduct(auth.supabase, auth.user.id, body.product);
  }
  if (body.type === 'save-all') {
    return saveProducts(auth.supabase, auth.user.id, body.products);
  }
  if (body.type !== 'message') {
    return NextResponse.json({ error: 'Unsupported request.' }, { status: 400 });
  }
  const message = typeof body.message === 'string' ? body.message.trim() : '';
  if (!message) return NextResponse.json({ error: 'Enter a question.' }, { status: 400 });
  const action = typeof body.action === 'string' && ACTIONS.has(body.action as AssistantAction)
    ? (body.action as AssistantAction)
    : null;
  const requestedId = typeof body.conversationId === 'string' ? body.conversationId : null;
  const product = isRecord(body.product) ? (body.product as unknown as CommerceOpportunity) : null;

  let conversationId = requestedId;
  let persistenceWarning: string | null = null;
  if (!conversationId) {
    const created = await auth.supabase
      .from('commerce_conversations')
      .insert({
        owner_id: auth.user.id,
        title: message.slice(0, 80),
      })
      .select('id')
      .single();
    if (created.error || !created.data) {
      persistenceWarning = schemaWarning(created.error) || 'The conversation could not be saved.';
    } else {
      conversationId = created.data.id;
    }
  }

  let history: Array<{ role: 'user' | 'assistant'; content: string }> = [];
  if (conversationId && !persistenceWarning) {
    const previous = await auth.supabase
      .from('commerce_messages')
      .select('role,content')
      .eq('conversation_id', conversationId)
      .eq('owner_id', auth.user.id)
      .order('created_at', { ascending: false })
      .limit(6);
    if (previous.error) persistenceWarning = schemaWarning(previous.error) || persistenceWarning;
    history = (previous.data ?? []).reverse().flatMap((item) =>
      item.role === 'user' || item.role === 'assistant'
        ? [{ role: item.role, content: item.content }]
        : [],
    );
  }

  let turn: Awaited<ReturnType<typeof runAssistantTurn>>;
  try {
    turn = await runAssistantTurn({ message, action, product, history });
  } catch (error) {
    const detail = error instanceof Error ? error.message : 'The assistant failed.';
    return NextResponse.json({ error: detail }, { status: 502 });
  }

  if (conversationId && !persistenceWarning) {
    const saved = await auth.supabase.from('commerce_messages').insert([
      {
        owner_id: auth.user.id,
        conversation_id: conversationId,
        role: 'user',
        content: message,
        payload: { action },
      },
      {
        owner_id: auth.user.id,
        conversation_id: conversationId,
        role: 'assistant',
        content: turn.reply,
        payload: {
          products: turn.products,
          limitations: turn.limitations,
          sources: turn.sources.map((source) => ({
            title: source.title,
            url: source.url,
            retrievedAt: source.retrievedAt,
          })),
          provider: turn.provider,
          model: turn.model,
          researched: turn.researched,
        },
      },
    ]);
    if (saved.error) persistenceWarning = schemaWarning(saved.error) || 'The reply could not be saved.';
    await auth.supabase
      .from('commerce_conversations')
      .update({ updated_at: new Date().toISOString() })
      .eq('id', conversationId)
      .eq('owner_id', auth.user.id);
  }

  return NextResponse.json({
    conversationId,
    reply: turn.reply,
    products: turn.products,
    limitations: turn.limitations,
    provider: turn.provider,
    model: turn.model,
    researched: turn.researched,
    warning: persistenceWarning,
  });
}

async function saveProduct(
  supabase: NonNullable<Awaited<ReturnType<typeof createServerSupabaseClient>>>,
  ownerId: string,
  value: unknown,
) {
  if (!isRecord(value) || typeof value.name !== 'string' || !value.name.trim()) {
    return NextResponse.json({ error: 'A product package is required.' }, { status: 400 });
  }
  const product = value as unknown as CommerceOpportunity;
  const currency = /^[A-Z]{3}$/.test(product.sourcingCost?.currency || '')
    ? product.sourcingCost.currency
    : 'ZAR';
  const row = {
    owner_id: ownerId,
    name: product.name.slice(0, 180),
    description: product.description?.slice(0, 2000) || null,
    category: product.category?.slice(0, 80) || null,
    market: 'South Africa',
    source_url: product.sources?.[0]?.url || null,
    image_url: product.images?.[0]?.url || null,
    image_source_url: product.images?.[0]?.sourceUrl || null,
    image_source_name: product.images?.[0]?.sourceName?.slice(0, 180) || null,
    image_rights_status: product.images?.[0] ? 'review_required' : 'unverified',
    lifecycle_status: 'discovered',
    selling_price_zar: product.sellingPriceZar,
    target_audience: product.targetCustomer?.slice(0, 240) || null,
    is_favorite: true,
    acquisition_cost: product.sourcingCost?.amount,
    acquisition_currency: currency,
    notes: packageToMarkdown(product).slice(0, 8000),
    selling_package: product,
    updated_at: new Date().toISOString(),
  };
  let saved = await supabase.from('commerce_products').insert(row).select('id,name').single();
  if (saved.error && isMissingSchemaColumn(saved.error)) {
    const withoutPackage = { ...row } as Partial<typeof row>;
    delete withoutPackage.selling_package;
    saved = await supabase.from('commerce_products').insert(withoutPackage).select('id,name').single();
  }
  if (saved.error || !saved.data) {
    return NextResponse.json(
      { error: schemaWarning(saved.error) || 'The product could not be saved.' },
      { status: 400 },
    );
  }
  return NextResponse.json({
    productId: saved.data.id,
    name: saved.data.name,
    imageWarning: product.images?.[0]
      ? 'The picture is a research reference. It is not marked as authorised for a commercial listing.'
      : null,
  });
}

async function saveProducts(
  supabase: NonNullable<Awaited<ReturnType<typeof createServerSupabaseClient>>>,
  ownerId: string,
  value: unknown,
) {
  if (!Array.isArray(value) || value.length === 0) {
    return NextResponse.json({ error: 'No product packages were provided.' }, { status: 400 });
  }
  const valid = value.filter(
    (item): item is CommerceOpportunity =>
      isRecord(item) && typeof item.name === 'string' && Boolean(item.name.trim()),
  );
  if (valid.length === 0) {
    return NextResponse.json({ error: 'No valid product packages were provided.' }, { status: 400 });
  }
  const rows = valid.map((product) => {
    const currency = /^[A-Z]{3}$/.test(product.sourcingCost?.currency || '')
      ? product.sourcingCost.currency
      : 'ZAR';
    return {
      owner_id: ownerId,
      name: product.name.slice(0, 180),
      description: product.description?.slice(0, 2000) || null,
      category: product.category?.slice(0, 80) || null,
      market: 'South Africa',
      source_url: product.sources?.[0]?.url || null,
      image_url: product.images?.[0]?.url || null,
      image_source_url: product.images?.[0]?.sourceUrl || null,
      image_source_name: product.images?.[0]?.sourceName?.slice(0, 180) || null,
      image_rights_status: product.images?.[0] ? 'review_required' : 'unverified',
      lifecycle_status: 'discovered',
      selling_price_zar: product.sellingPriceZar,
      target_audience: product.targetCustomer?.slice(0, 240) || null,
      is_favorite: true,
      acquisition_cost: product.sourcingCost?.amount,
      acquisition_currency: currency,
      notes: packageToMarkdown(product).slice(0, 8000),
      selling_package: product,
      updated_at: new Date().toISOString(),
    };
  });
  let saved = await supabase.from('commerce_products').insert(rows).select('id,name');
  if (saved.error && isMissingSchemaColumn(saved.error)) {
    const withoutPackage = rows.map((row) => {
      const fallback = { ...row } as Partial<typeof row>;
      delete fallback.selling_package;
      return fallback;
    });
    saved = await supabase.from('commerce_products').insert(withoutPackage).select('id,name');
  }
  if (saved.error) {
    return NextResponse.json(
      { error: schemaWarning(saved.error) || 'The products could not be saved.' },
      { status: 400 },
    );
  }
  return NextResponse.json({
    savedCount: saved.data?.length ?? valid.length,
    imageWarning:
      'Pictures are research references unless their reuse rights are authorised for commercial listings.',
  });
}
