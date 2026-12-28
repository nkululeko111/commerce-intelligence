import { NextResponse } from 'next/server';
import { createServerSupabaseClient } from '@/lib/supabase/server';

type ImageResult = {
  url: string;
  description: string;
  sourceName: string;
  sourceUrl: string;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function publicHttpUrl(value: unknown) {
  if (typeof value !== 'string') return null;
  try {
    const url = new URL(value);
    if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) return null;
    return url.toString();
  } catch {
    return null;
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

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Request must contain valid JSON.' }, { status: 400 });
  }
  if (!isRecord(body)) {
    return NextResponse.json({ error: 'Image request is invalid.' }, { status: 400 });
  }
  const action = body.action;
  const productId = body.productId;
  if (
    typeof action !== 'string' ||
    !['search', 'attach', 'remove'].includes(action) ||
    typeof productId !== 'string'
  ) {
    return NextResponse.json(
      { error: 'A valid product and image action are required.' },
      { status: 400 },
    );
  }

  const { data: product, error: productError } = await supabase
    .from('commerce_products')
    .select('id,name,description,category,target_audience,specifications')
    .eq('id', productId)
    .eq('owner_id', user.id)
    .maybeSingle();
  if (productError)
    return NextResponse.json({ error: 'Product could not be loaded.' }, { status: 503 });
  if (!product) return NextResponse.json({ error: 'Product not found.' }, { status: 404 });

  if (action === 'remove') {
    const { error } = await supabase
      .from('commerce_products')
      .update({
        image_url: null,
        image_source_url: null,
        image_source_name: null,
        image_rights_status: 'unverified',
        updated_at: new Date().toISOString(),
      })
      .eq('id', productId)
      .eq('owner_id', user.id);
    if (error) return NextResponse.json({ error: 'Image could not be removed.' }, { status: 400 });
    return NextResponse.json({ removed: true });
  }

  if (action === 'attach') {
    const imageUrl = publicHttpUrl(body.imageUrl);
    const sourceUrl = publicHttpUrl(body.sourceUrl);
    const sourceName =
      typeof body.sourceName === 'string' ? body.sourceName.trim().slice(0, 240) : '';
    if (!imageUrl || !sourceUrl || !sourceName) {
      return NextResponse.json(
        { error: 'Select an image and a valid source page before attaching it.' },
        { status: 400 },
      );
    }
    const { error } = await supabase
      .from('commerce_products')
      .update({
        image_url: imageUrl,
        image_source_url: sourceUrl,
        image_source_name: sourceName,
        image_rights_status: 'review_required',
        updated_at: new Date().toISOString(),
      })
      .eq('id', productId)
      .eq('owner_id', user.id);
    if (error) return NextResponse.json({ error: 'Image could not be attached.' }, { status: 400 });
    return NextResponse.json({
      attached: true,
      usageStatus: 'review_required',
      warning:
        'Image attached with rights unverified. Confirm supplier authorization or permitted reuse before public publication.',
    });
  }

  const apiKey = process.env.TAVILY_API_KEY?.trim();
  if (!apiKey) {
    return NextResponse.json(
      { error: 'TAVILY_API_KEY is not configured for image search.' },
      { status: 503 },
    );
  }
  const category = typeof body.category === 'string' ? body.category.trim() : '';
  const keywords = typeof body.keywords === 'string' ? body.keywords.trim() : '';
  const query = [product.name, category || product.category || '', keywords]
    .map((value) => value.trim())
    .filter(Boolean)
    .join(' ')
    .slice(0, 240);
  if (!query) return NextResponse.json({ error: 'A product name is required.' }, { status: 400 });

  try {
    const tavilyResponse = await fetch('https://api.tavily.com/search', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        api_key: apiKey,
        query,
        search_depth: 'basic',
        max_results: 8,
        include_images: true,
        include_image_descriptions: true,
        include_usage: true,
        safe_search: true,
      }),
      signal: AbortSignal.timeout(25_000),
    });
    if (!tavilyResponse.ok) {
      const detail = (await tavilyResponse.text()).slice(0, 300);
      throw new Error(`Tavily returned HTTP ${tavilyResponse.status}${detail ? `: ${detail}` : ''}`);
    }
    const response = (await tavilyResponse.json()) as {
      results?: Array<{
        title?: string;
        url?: string;
        images?: unknown[];
      }>;
      images?: unknown[];
    };
    const sourceResults = (response.results || []).slice(0, 8);
    const images: ImageResult[] = [];
    for (const result of sourceResults) {
      const sourceUrl = publicHttpUrl(result.url);
      if (!sourceUrl) continue;
      for (const image of result.images || []) {
        const imageUrl = publicHttpUrl(typeof image === 'string' ? image : isRecord(image) ? image.url : null);
        if (!imageUrl) continue;
        images.push({
          url: imageUrl,
          description:
            (isRecord(image) && typeof image.description === 'string' ? image.description : '') ||
            result.title ||
            'Product image result',
          sourceName: result.title || new URL(sourceUrl).hostname,
          sourceUrl,
        });
      }
    }
    for (const image of response.images || []) {
      const imageUrl = publicHttpUrl(typeof image === 'string' ? image : isRecord(image) ? image.url : null);
      if (!imageUrl || images.some((item) => item.url === imageUrl)) continue;
      const description =
        isRecord(image) && typeof image.description === 'string' ? image.description : '';
      const sourceResult = sourceResults.find(
        (result) => description && result.title && description.includes(result.title),
      );
      const sourceUrl = sourceResult ? publicHttpUrl(sourceResult.url) : null;
      if (!sourceUrl) continue;
      images.push({
        url: imageUrl,
        description: description || 'Product image result',
        sourceName: sourceResult?.title || new URL(sourceUrl).hostname,
        sourceUrl,
      });
    }
    return NextResponse.json({
      query,
      images: images.slice(0, 20),
      warning:
        'Search results are not evidence of reuse permission. Verify the source licence or supplier authorization before publication.',
    });
  } catch (error) {
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? `Image search failed: ${error.message.slice(0, 400)}`
            : 'Image search failed.',
      },
      { status: 502 },
    );
  }
}
