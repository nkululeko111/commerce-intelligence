import { NextResponse } from 'next/server';
import { getPublicProductPageUrl } from '@/lib/commerce-intelligence/public-product';
import { createServerSupabaseClient } from '@/lib/supabase/server';

const allowedActions = new Set([
  'request_approval',
  'prepared',
  'submitted',
  'approved',
  'rejected',
]);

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
  const reference = textValue(form, 'reference');
  const note = textValue(form, 'note');
  if (!productId || !allowedActions.has(action) || reference.length > 240 || note.length > 1000) {
    return NextResponse.json(
      { error: 'Amazon listing tracking details are invalid.' },
      { status: 400 },
    );
  }
  if ((action === 'approved' || action === 'rejected') && !note) {
    return NextResponse.json(
      { error: 'Record a reason for the Seller Central decision.' },
      { status: 400 },
    );
  }

  const { data: product, error: productError } = await supabase
    .from('commerce_products')
    .select('id,name')
    .eq('id', productId)
    .eq('owner_id', user.id)
    .maybeSingle();
  if (productError)
    return NextResponse.json({ error: 'Product could not be loaded.' }, { status: 503 });
  if (!product) return NextResponse.json({ error: 'Product not found.' }, { status: 404 });

  if (action === 'request_approval') {
    const { data: publicPage, error: pageError } = await supabase
      .from('commerce_product_pages')
      .select('published_at')
      .eq('product_id', productId)
      .eq('owner_id', user.id)
      .eq('is_published', true)
      .maybeSingle();
    if (pageError)
      return NextResponse.json(
        { error: 'Published product page could not be loaded.' },
        { status: 503 },
      );
    if (!publicPage)
      return NextResponse.json(
        { error: 'Publish the public product page before requesting listing approval.' },
        { status: 409 },
      );

    const { data: previousApproval, error: approvalReadError } = await supabase
      .from('commerce_approval_requests')
      .select('id,status,decided_at')
      .eq('product_id', productId)
      .eq('owner_id', user.id)
      .eq('action_type', 'publish_listing')
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle();
    if (approvalReadError)
      return NextResponse.json(
        { error: 'Listing approval state could not be loaded.' },
        { status: 503 },
      );
    if (previousApproval?.status === 'pending') {
      const redirectUrl = new URL(`/commerce-intelligence/products/${productId}`, request.url);
      redirectUrl.searchParams.set('amazon', 'approval_pending');
      return NextResponse.redirect(redirectUrl, 303);
    }
    if (
      previousApproval?.status === 'approved' &&
      previousApproval.decided_at &&
      new Date(previousApproval.decided_at).getTime() >= new Date(publicPage.published_at).getTime()
    ) {
      const redirectUrl = new URL(`/commerce-intelligence/products/${productId}`, request.url);
      redirectUrl.searchParams.set('amazon', 'approval_approved');
      return NextResponse.redirect(redirectUrl, 303);
    }
    const { error } = await supabase.from('commerce_approval_requests').insert({
      owner_id: user.id,
      action_type: 'publish_listing',
      product_id: productId,
      title: `Approve Amazon listing preparation: ${product.name}`,
      summary:
        'Owner approval required before preparing this public product page for Seller Central submission.',
    });
    if (error)
      return NextResponse.json(
        { error: 'Listing approval request could not be saved.' },
        { status: 400 },
      );
    const redirectUrl = new URL(`/commerce-intelligence/products/${productId}`, request.url);
    redirectUrl.searchParams.set('amazon', 'approval_requested');
    return NextResponse.redirect(redirectUrl, 303);
  }

  let publicUrl: string | null = null;
  if (action === 'prepared') {
    const { data: publicPage, error: pageError } = await supabase
      .from('commerce_product_pages')
      .select('slug,is_published')
      .eq('product_id', productId)
      .eq('owner_id', user.id)
      .maybeSingle();
    if (pageError)
      return NextResponse.json(
        { error: 'Published product page could not be loaded.' },
        { status: 503 },
      );
    if (!publicPage?.is_published)
      return NextResponse.json(
        { error: 'Publish the public product page before preparing a listing.' },
        { status: 409 },
      );
    try {
      publicUrl = getPublicProductPageUrl(publicPage.slug, request.url);
    } catch {
      return NextResponse.json(
        { error: 'Configure the public site URL before preparing a listing.' },
        { status: 503 },
      );
    }
  }

  const { error } = await supabase.rpc('transition_commerce_amazon_listing', {
    p_product_id: productId,
    p_action: action,
    p_reference: reference || null,
    p_note: note || null,
    p_public_url: publicUrl,
  });
  if (error) {
    return NextResponse.json(
      {
        error: isMissingFunction(error)
          ? 'Apply migration 20261210002000_commerce_public_pages_and_pricing.sql before tracking Amazon listings.'
          : 'Amazon listing status could not be updated. Check that the public product page is published and the status transition is valid.',
      },
      { status: isMissingFunction(error) ? 409 : 400 },
    );
  }

  const redirectUrl = new URL(`/commerce-intelligence/products/${productId}`, request.url);
  redirectUrl.searchParams.set('amazon', action);
  return NextResponse.redirect(redirectUrl, 303);
}
