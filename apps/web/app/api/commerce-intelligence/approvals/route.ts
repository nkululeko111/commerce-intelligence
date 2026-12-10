import { NextResponse } from 'next/server';
import { getConceptImage, getListingPackage } from '@/lib/commerce-intelligence/product-package';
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
  const id = String(form.get('id') ?? '');
  const decision = String(form.get('decision') ?? '');
  const action = String(form.get('action') ?? '');
  const productId = String(form.get('productId') ?? '');
  const notes = String(form.get('notes') ?? '').trim() || null;
  if (action === 'request_product_approval') {
    if (!productId)
      return NextResponse.json({ error: 'A valid product is required.' }, { status: 400 });
    const { data: product, error: productError } = await supabase
      .from('commerce_products')
      .select('id,name')
      .eq('id', productId)
      .eq('owner_id', user.id)
      .maybeSingle();
    if (productError)
      return NextResponse.json({ error: 'Product could not be loaded.' }, { status: 503 });
    if (!product) return NextResponse.json({ error: 'Product not found.' }, { status: 404 });

    const [
      { data: evidence },
      { data: offers },
      { data: scenario },
      { data: productDetail },
      { data: existing, error: existingError },
    ] = await Promise.all([
      supabase
        .from('commerce_research_evidence')
        .select('id')
        .eq('owner_id', user.id)
        .eq('product_id', productId)
        .limit(1),
      supabase
        .from('commerce_supplier_offers')
        .select('id')
        .eq('owner_id', user.id)
        .eq('product_id', productId)
        .limit(1),
      supabase
        .from('commerce_financial_scenarios')
        .select('id')
        .eq('owner_id', user.id)
        .eq('product_id', productId)
        .limit(1)
        .maybeSingle(),
      supabase
        .from('commerce_products')
        .select(
          'description,category,target_audience,specifications,variants,image_url,image_rights_status',
        )
        .eq('id', productId)
        .eq('owner_id', user.id)
        .single(),
      supabase
        .from('commerce_approval_requests')
        .select('id,status')
        .eq('owner_id', user.id)
        .eq('product_id', productId)
        .eq('action_type', 'approve_product')
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle(),
    ]);
    if (!productDetail)
      return NextResponse.json(
        { error: 'Product readiness could not be checked.' },
        { status: 503 },
      );
    const listingPackage = getListingPackage(productDetail.specifications);
    const conceptImage = getConceptImage(productDetail.specifications);
    const missing = [
      !productDetail.description ? 'description' : null,
      !productDetail.category ? 'category' : null,
      !productDetail.target_audience ? 'target customer' : null,
      !Array.isArray(productDetail.variants) || productDetail.variants.length === 0
        ? 'variations'
        : null,
      !listingPackage ? 'listing package' : null,
      !evidence?.length ? 'product research evidence' : null,
      !offers?.length ? 'supplier quotation' : null,
      !scenario ? 'financial scenario' : null,
      !productDetail.image_url && !conceptImage ? 'product image or concept image' : null,
    ].filter((item): item is string => Boolean(item));
    if (missing.length > 0) {
      return NextResponse.redirect(
        new URL(
          `/commerce-intelligence/products/${productId}?approval=missing&missing=${encodeURIComponent(missing.join(', '))}`,
          request.url,
        ),
        303,
      );
    }
    if (existingError)
      return NextResponse.json({ error: 'Approval state could not be loaded.' }, { status: 503 });
    if (existing?.status === 'pending') {
      return NextResponse.redirect(
        new URL(`/commerce-intelligence/products/${productId}?approval=pending`, request.url),
        303,
      );
    }
    const { error: insertError } = await supabase.from('commerce_approval_requests').insert({
      owner_id: user.id,
      action_type: 'approve_product',
      product_id: productId,
      title: `Approve product: ${product.name}`,
      summary: 'Human approval required before the product is marked ready to sell.',
    });
    if (insertError)
      return NextResponse.json(
        { error: 'Approval request could not be created.' },
        { status: 400 },
      );
    return NextResponse.redirect(
      new URL(`/commerce-intelligence/products/${productId}?approval=requested`, request.url),
      303,
    );
  }
  if (!id || !['approved', 'rejected'].includes(decision)) {
    return NextResponse.json({ error: 'Invalid approval decision.' }, { status: 400 });
  }

  const { error } = await supabase
    .from('commerce_approval_requests')
    .update({
      status: decision,
      decision_notes: notes,
      decided_by: user.id,
      decided_at: new Date().toISOString(),
    })
    .eq('id', id)
    .eq('owner_id', user.id);

  if (error) return NextResponse.json({ error: error.message }, { status: 400 });
  return NextResponse.redirect(new URL('/commerce-intelligence/approvals', request.url));
}
