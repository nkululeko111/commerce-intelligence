import { NextResponse } from 'next/server';
import { isIP } from 'node:net';
import {
  createPublicProductSlug,
  getProductPageReadiness,
  getPublicProductPageUrl,
} from '@/lib/commerce-intelligence/public-product';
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
  if (!productId || !['publish', 'unpublish', 'verify_access'].includes(action)) {
    return NextResponse.json(
      { error: 'A valid product and page action are required.' },
      { status: 400 },
    );
  }

  const { data: product, error: productError } = await supabase
    .from('commerce_products')
    .select('*')
    .eq('id', productId)
    .eq('owner_id', user.id)
    .maybeSingle();
  if (productError) {
    return NextResponse.json({ error: 'Product details could not be loaded.' }, { status: 503 });
  }
  if (!product) return NextResponse.json({ error: 'Product not found.' }, { status: 404 });

  const { data: currentPage, error: pageError } = await supabase
    .from('commerce_product_pages')
    .select('slug,is_published')
    .eq('product_id', productId)
    .eq('owner_id', user.id)
    .maybeSingle();
  if (pageError && pageError.code !== 'PGRST116') {
    return NextResponse.json(
      {
        error:
          'Apply migration 20261210002000_commerce_public_pages_and_pricing.sql before publishing product pages.',
      },
      { status: 409 },
    );
  }

  if (action === 'verify_access') {
    const configuredBase =
      process.env.COMMERCE_PUBLIC_SITE_URL?.trim() ||
      process.env.NEXT_PUBLIC_SITE_URL?.trim() ||
      process.env.NEXT_PUBLIC_APP_URL?.trim();
    if (!currentPage?.slug || !currentPage.is_published) {
      return NextResponse.json(
        { error: 'Publish the product page before checking public access.' },
        { status: 409 },
      );
    }
    if (!configuredBase) {
      return NextResponse.json(
        {
          error:
            'Set COMMERCE_PUBLIC_SITE_URL to the deployed HTTPS site origin before checking public access.',
        },
        { status: 409 },
      );
    }

    let baseUrl: URL;
    try {
      baseUrl = new URL(configuredBase);
    } catch {
      return NextResponse.json(
        { error: 'COMMERCE_PUBLIC_SITE_URL is not a valid URL.' },
        { status: 503 },
      );
    }
    if (
      baseUrl.protocol !== 'https:' ||
      baseUrl.username ||
      baseUrl.password ||
      isIP(baseUrl.hostname) ||
      !baseUrl.hostname.includes('.') ||
      baseUrl.hostname.endsWith('.localhost') ||
      baseUrl.hostname.endsWith('.local')
    ) {
      return NextResponse.json(
        {
          error:
            'Configure a public HTTPS domain in COMMERCE_PUBLIC_SITE_URL before checking access.',
        },
        { status: 503 },
      );
    }

    const publicUrl = getPublicProductPageUrl(currentPage.slug, request.url);
    let response: Response;
    try {
      response = await fetch(publicUrl, {
        method: 'HEAD',
        redirect: 'manual',
        signal: AbortSignal.timeout(8000),
        headers: { 'User-Agent': 'ZarHorizonCommercePageCheck/1.0' },
      });
    } catch {
      return NextResponse.json(
        {
          error:
            'The public product page could not be reached. Check the deployment, DNS, and public route.',
        },
        { status: 502 },
      );
    }
    if (response.status !== 200) {
      return NextResponse.json(
        {
          error: `Public page check returned HTTP ${response.status}; only HTTP 200 confirms access.`,
        },
        { status: 502 },
      );
    }

    const { error } = await supabase.rpc('record_commerce_product_page_access_check', {
      p_product_id: productId,
      p_public_url: publicUrl,
    });
    if (error) {
      return NextResponse.json(
        {
          error: isMissingFunction(error)
            ? 'Apply migration 20261210002000_commerce_public_pages_and_pricing.sql before saving the access check.'
            : 'Public access was reached but its verification could not be saved.',
        },
        { status: isMissingFunction(error) ? 409 : 400 },
      );
    }
    const redirectUrl = new URL(`/commerce-intelligence/products/${productId}`, request.url);
    redirectUrl.searchParams.set('publicPage', 'access_checked');
    return NextResponse.redirect(redirectUrl, 303);
  }

  if (action === 'publish') {
    const missing = getProductPageReadiness(product);
    if (missing.length) {
      return NextResponse.json(
        { error: `Complete the product page before publishing: ${missing.join(', ')}.` },
        { status: 400 },
      );
    }
    if (form.get('contentRightsConfirmed') !== 'on' || form.get('imageRightsConfirmed') !== 'on') {
      return NextResponse.json(
        { error: 'Confirm that the product content and image are authorized for public use.' },
        { status: 400 },
      );
    }
  }

  const slug = currentPage?.slug ?? createPublicProductSlug(product);
  if (action === 'publish') {
    try {
      getPublicProductPageUrl(slug, request.url);
    } catch {
      return NextResponse.json(
        {
          error: 'Configure a valid public HTTP or HTTPS site URL before publishing product pages.',
        },
        { status: 503 },
      );
    }
  }
  const { data, error } = await supabase.rpc('publish_commerce_product_page', {
    p_product_id: productId,
    p_slug: slug,
    p_publish: action === 'publish',
    p_content_rights_confirmed: form.get('contentRightsConfirmed') === 'on',
    p_image_rights_confirmed: form.get('imageRightsConfirmed') === 'on',
  });
  if (error) {
    return NextResponse.json(
      {
        error: isMissingFunction(error)
          ? 'Apply migration 20261210002000_commerce_public_pages_and_pricing.sql before publishing product pages.'
          : 'The public product page could not be updated. Check content rights and product completeness.',
      },
      { status: isMissingFunction(error) ? 409 : 400 },
    );
  }
  if (action === 'publish' && data !== slug) {
    return NextResponse.json(
      { error: 'Published page returned an unexpected permanent URL.' },
      { status: 500 },
    );
  }

  const redirectUrl = new URL(`/commerce-intelligence/products/${productId}`, request.url);
  redirectUrl.searchParams.set('publicPage', action === 'publish' ? 'published' : 'unpublished');
  return NextResponse.redirect(redirectUrl, 303);
}
