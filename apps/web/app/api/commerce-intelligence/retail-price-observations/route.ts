import { NextResponse } from 'next/server';
import { createServerSupabaseClient } from '@/lib/supabase/server';

function isMissingFunction(error: { code?: string; message?: string }) {
  return (
    error.code === 'PGRST202' ||
    error.code === '42883' ||
    /could not find the function|function .* does not exist/i.test(error.message || '')
  );
}

function textValue(form: FormData, key: string) {
  const value = form.get(key);
  return typeof value === 'string' ? value.trim() : '';
}

function validHttpUrl(value: string) {
  try {
    const url = new URL(value);
    return (
      ['http:', 'https:'].includes(url.protocol) &&
      !url.username &&
      !url.password &&
      url.hostname.length > 0
    );
  } catch {
    return false;
  }
}

export async function POST(request: Request) {
  const supabase = await createServerSupabaseClient();
  if (!supabase)
    return NextResponse.json({ error: 'Supabase is not configured.' }, { status: 503 });

  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: 'Authentication required.' }, { status: 401 });

  const form = await request.formData();
  const productId = textValue(form, 'productId');
  const action = textValue(form, 'action');

  if (action === 'review') {
    const observationId = textValue(form, 'observationId');
    const status = textValue(form, 'status');
    const note = textValue(form, 'note');
    const productMatchConfirmed = form.get('productMatchConfirmed') === 'on';
    if (
      !observationId ||
      !['unverified', 'verified', 'review_required'].includes(status) ||
      !note ||
      note.length > 1000
    ) {
      return NextResponse.json(
        { error: 'Retail price review details are invalid.' },
        { status: 400 },
      );
    }

    const { data: observation, error: observationError } = await supabase
      .from('commerce_retail_price_observations')
      .select('product_id')
      .eq('id', observationId)
      .eq('owner_id', user.id)
      .maybeSingle();
    if (observationError)
      return NextResponse.json(
        { error: 'Retail price observation could not be loaded.' },
        { status: 503 },
      );
    if (!observation)
      return NextResponse.json({ error: 'Retail price observation not found.' }, { status: 404 });

    const { error } = await supabase.rpc('review_commerce_retail_price_observation', {
      p_observation_id: observationId,
      p_new_status: status,
      p_product_match_confirmed: productMatchConfirmed,
      p_note: note,
    });
    if (error) {
      return NextResponse.json(
        {
          error: isMissingFunction(error)
            ? 'Apply migration 20261210002000_commerce_public_pages_and_pricing.sql before verifying retailer prices.'
            : 'Retailer price review could not be saved. Verification requires a source URL and confirmed product match.',
        },
        { status: isMissingFunction(error) ? 409 : 400 },
      );
    }
    const redirectUrl = new URL(
      `/commerce-intelligence/products/${observation.product_id}`,
      request.url,
    );
    redirectUrl.searchParams.set('retail', 'reviewed');
    return NextResponse.redirect(redirectUrl, 303);
  }

  const retailerName = textValue(form, 'retailerName');
  const sourceUrl = textValue(form, 'sourceUrl');
  const currency = textValue(form, 'currency').toUpperCase();
  const priceText = textValue(form, 'price');
  const availability = textValue(form, 'availability');
  const price = Number(priceText);
  if (
    !productId ||
    retailerName.length < 1 ||
    retailerName.length > 240 ||
    sourceUrl.length > 2000 ||
    !validHttpUrl(sourceUrl) ||
    !/^[A-Z]{3}$/.test(currency) ||
    !/^\d{1,12}(?:\.\d{1,2})?$/.test(priceText) ||
    !Number.isFinite(price) ||
    price <= 0 ||
    availability.length > 240
  ) {
    return NextResponse.json(
      { error: 'Retailer price observation fields are invalid.' },
      { status: 400 },
    );
  }

  const { data: product, error: productError } = await supabase
    .from('commerce_products')
    .select('id')
    .eq('id', productId)
    .eq('owner_id', user.id)
    .maybeSingle();
  if (productError)
    return NextResponse.json({ error: 'Product could not be loaded.' }, { status: 503 });
  if (!product) return NextResponse.json({ error: 'Product not found.' }, { status: 404 });

  const { error } = await supabase.from('commerce_retail_price_observations').insert({
    owner_id: user.id,
    product_id: productId,
    retailer_name: retailerName,
    source_url: sourceUrl,
    currency,
    price,
    availability: availability || null,
    observed_at: new Date().toISOString(),
    verification_status: 'unverified',
  });
  if (error) {
    return NextResponse.json(
      {
        error:
          'Retailer price observation could not be saved. Apply migration 20261210002000_commerce_public_pages_and_pricing.sql if needed.',
      },
      { status: 409 },
    );
  }

  const redirectUrl = new URL(`/commerce-intelligence/products/${productId}`, request.url);
  redirectUrl.searchParams.set('retail', 'recorded');
  return NextResponse.redirect(redirectUrl, 303);
}
