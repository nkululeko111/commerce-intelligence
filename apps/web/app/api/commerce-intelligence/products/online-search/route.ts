import { NextResponse } from 'next/server';
import { createServerSupabaseClient } from '@/lib/supabase/server';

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

  const query =
    body && typeof body === 'object' && 'query' in body && typeof body.query === 'string'
      ? body.query.trim().slice(0, 120)
      : '';
  if (!query)
    return NextResponse.json({ error: 'Enter a product to search for.' }, { status: 400 });

  const apiKey = process.env.TAVILY_API_KEY?.trim();
  if (!apiKey)
    return NextResponse.json({ error: 'TAVILY_API_KEY is not configured.' }, { status: 503 });

  try {
    const tavilyResponse = await fetch('https://api.tavily.com/search', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        api_key: apiKey,
        query: `${query} product buy`,
        search_depth: 'advanced',
        max_results: 8,
        include_images: true,
        include_image_descriptions: true,
        safe_search: true,
      }),
    });
    if (!tavilyResponse.ok) {
      const detail = (await tavilyResponse.text()).slice(0, 300);
      throw new Error(`provider returned ${tavilyResponse.status}${detail ? `: ${detail}` : ''}`);
    }
    const response = (await tavilyResponse.json()) as {
      results?: Array<{
        title?: string;
        url?: string;
        content?: string;
        images?: Array<{ url?: string }>;
      }>;
    };

    const results = (response.results || [])
      .slice(0, 8)
      .map((result) => {
        const sourceUrl = publicHttpUrl(result.url);
        if (!sourceUrl) return null;
        const images = (result.images || [])
          .map((image) => publicHttpUrl(image.url))
          .filter((url): url is string => Boolean(url))
          .filter((url, index, urls) => urls.indexOf(url) === index)
          .slice(0, 3);
        return {
          title: result.title || 'Product result',
          description: result.content || '',
          sourceUrl,
          sourceName: new URL(sourceUrl).hostname.replace(/^www\./, ''),
          images,
        };
      })
      .filter((result): result is NonNullable<typeof result> => Boolean(result));

    return NextResponse.json({
      query,
      results,
      warning:
        'Online results are references, not verified listings or evidence of reuse permission.',
    });
  } catch (error) {
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? `Product search failed: ${error.message.slice(0, 400)}`
            : 'Product search failed.',
      },
      { status: 502 },
    );
  }
}
