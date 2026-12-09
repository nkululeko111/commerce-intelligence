import { NextResponse } from 'next/server';
import { getResearchProviderReadiness } from '@/lib/commerce-intelligence/research';
import { createServerSupabaseClient } from '@/lib/supabase/server';

function isMissingResearchSchema(error: { code?: string; message?: string }) {
  return (
    error.code === '42P01' ||
    error.code === '42703' ||
    error.code === 'PGRST204' ||
    error.code === 'PGRST205' ||
    /relation .*commerce_research_(jobs|schedules).* does not exist|column .* does not exist/i.test(
      error.message || '',
    )
  );
}

function field(form: FormData, name: string) {
  const value = form.get(name);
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

  const readiness = getResearchProviderReadiness();
  if (
    !readiness.searchConfigured ||
    !readiness.llmConfigured ||
    !readiness.workerConfigured ||
    readiness.providerConfigurationError
  ) {
    return NextResponse.json(
      {
        error: readiness.providerConfigurationError
          ? readiness.providerConfigurationError
          : 'Configure Tavily or optional SearXNG, a commerce LLM, and the research worker before queuing research.',
      },
      { status: 503 },
    );
  }

  const form = await request.formData();
  const researchQuestion = field(form, 'research_question');
  const geography = field(form, 'geography') || 'South Africa';
  const productId = field(form, 'product_id');
  if (
    researchQuestion.length < 10 ||
    researchQuestion.length > 500 ||
    geography.length > 100 ||
    (productId &&
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(productId))
  ) {
    return NextResponse.json(
      { error: 'Enter a research question (10–500 characters), geography, and valid product.' },
      { status: 400 },
    );
  }

  if (productId) {
    const { data: product, error: productError } = await supabase
      .from('commerce_products')
      .select('id')
      .eq('id', productId)
      .eq('owner_id', user.id)
      .maybeSingle();
    if (productError)
      return NextResponse.json(
        { error: 'Could not verify the selected product.' },
        { status: 503 },
      );
    if (!product) return NextResponse.json({ error: 'Product not found.' }, { status: 404 });
  }

  const [{ count: activeCount, error: activeError }, { count: recentCount, error: recentError }] =
    await Promise.all([
      supabase
        .from('commerce_research_jobs')
        .select('id', { head: true, count: 'exact' })
        .eq('owner_id', user.id)
        .in('status', ['queued', 'running', 'retrying']),
      supabase
        .from('commerce_research_jobs')
        .select('id', { head: true, count: 'exact' })
        .eq('owner_id', user.id)
        .gte('created_at', new Date(Date.now() - 60 * 60 * 1000).toISOString()),
    ]);
  const schemaError = activeError || recentError;
  if (schemaError) {
    return NextResponse.json(
      {
        error: isMissingResearchSchema(schemaError)
          ? 'Apply the commerce research engine migration before queuing research.'
          : 'Research queue is unavailable.',
      },
      { status: isMissingResearchSchema(schemaError) ? 409 : 503 },
    );
  }
  if ((activeCount || 0) >= 2 || (recentCount || 0) >= 5) {
    return NextResponse.json(
      { error: 'Research limit reached: at most two active jobs and five jobs per hour.' },
      { status: 429 },
    );
  }

  const { data: job, error } = await supabase
    .from('commerce_research_jobs')
    .insert({
      owner_id: user.id,
      product_id: productId || null,
      research_question: researchQuestion,
      geography,
      status: 'queued',
    })
    .select('id')
    .single();
  if (error) {
    return NextResponse.json(
      {
        error: isMissingResearchSchema(error)
          ? 'Apply the commerce research engine migration before queuing research.'
          : 'Research job could not be queued.',
      },
      { status: isMissingResearchSchema(error) ? 409 : 503 },
    );
  }

  return NextResponse.redirect(
    new URL(`/commerce-intelligence/research?queued=${encodeURIComponent(job.id)}`, request.url),
    303,
  );
}
