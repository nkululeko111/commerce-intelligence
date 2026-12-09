import { NextResponse } from 'next/server';
import { createServerSupabaseClient } from '@/lib/supabase/server';

function safeReturnPath(value: FormDataEntryValue | null) {
  const path = typeof value === 'string' ? value : '';
  return (path === '/commerce-intelligence' || path.startsWith('/commerce-intelligence/')) &&
    !path.startsWith('//')
    ? path
    : '/commerce-intelligence/favorites';
}

export async function POST(request: Request) {
  const supabase = await createServerSupabaseClient();
  if (!supabase) {
    return NextResponse.json({ error: 'Supabase is not configured.' }, { status: 503 });
  }

  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return NextResponse.json({ error: 'Authentication required.' }, { status: 401 });
  }

  const form = await request.formData();
  const productId = String(form.get('product_id') ?? '');
  const favoriteValue = String(form.get('favorite') ?? '');
  if (!productId || !['true', 'false'].includes(favoriteValue)) {
    return NextResponse.json({ error: 'Invalid favorite request.' }, { status: 400 });
  }

  const { data, error } = await supabase
    .from('commerce_products')
    .update({ is_favorite: favoriteValue === 'true' })
    .eq('id', productId)
    .select('id')
    .maybeSingle();

  if (error) {
    return NextResponse.json(
      { error: 'Could not update favorite. Confirm the discovery UI migration was applied.' },
      { status: 400 },
    );
  }
  if (!data) return NextResponse.json({ error: 'Product not found.' }, { status: 404 });

  return NextResponse.redirect(new URL(safeReturnPath(form.get('return_to')), request.url), 303);
}
