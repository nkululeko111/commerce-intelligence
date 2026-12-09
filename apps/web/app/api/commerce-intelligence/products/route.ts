import { NextResponse } from 'next/server';
import { createServerSupabaseClient } from '@/lib/supabase/server';

export async function POST(request: Request) {
  const supabase = await createServerSupabaseClient();
  if (!supabase)
    return NextResponse.json({ error: 'Supabase is not configured.' }, { status: 503 });

  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: 'Authentication required.' }, { status: 401 });

  const form = await request.formData();
  const name = String(form.get('name') ?? '').trim();
  if (!name) return NextResponse.json({ error: 'Product name is required.' }, { status: 400 });

  const payload = {
    owner_id: user.id,
    name,
    description: String(form.get('description') ?? '').trim() || null,
    category: String(form.get('category') ?? '').trim() || null,
    market: String(form.get('market') ?? 'South Africa').trim(),
    source_url: String(form.get('source_url') ?? '').trim() || null,
    lifecycle_status: 'discovered',
  };

  const { data, error } = await supabase
    .from('commerce_products')
    .insert(payload)
    .select()
    .single();
  if (error) return NextResponse.json({ error: error.message }, { status: 400 });
  return NextResponse.redirect(new URL(`/commerce-intelligence/products/${data.id}`, request.url));
}
