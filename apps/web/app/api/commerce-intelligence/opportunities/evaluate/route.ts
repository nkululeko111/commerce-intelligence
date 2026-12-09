import { NextResponse } from 'next/server';
import { scoreOpportunity } from '@/lib/commerce-intelligence/opportunity';
import { createServerSupabaseClient } from '@/lib/supabase/server';

type JsonRecord = Record<string, unknown>;

const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const competitionPressures = new Set(['low', 'moderate', 'high', 'unknown']);

function isRecord(value: unknown): value is JsonRecord {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

type CompetitionPressure = 'low' | 'moderate' | 'high' | 'unknown';

function isCompetitionPressure(value: unknown): value is CompetitionPressure {
  return typeof value === 'string' && competitionPressures.has(value);
}

function missingSchema(error: { code?: string; message?: string }) {
  return (
    ['42P01', '42703', 'PGRST202', 'PGRST204', 'PGRST205'].includes(error.code || '') ||
    /relation .* does not exist|column .* does not exist|could not find the function/i.test(
      error.message || '',
    )
  );
}

function readExpectedEconomics(scenarios: unknown) {
  if (!Array.isArray(scenarios)) return null;
  const expected = scenarios.find((scenario) => isRecord(scenario) && scenario.name === 'expected');
  if (!isRecord(expected) || !isRecord(expected.economics)) return null;
  const profit = expected.economics.contributionProfitZar;
  const margin = expected.economics.contributionMargin;
  if (typeof profit !== 'number' || (margin !== null && typeof margin !== 'number')) return null;
  return { profit, margin };
}

function validDate(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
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
  let formSubmission = false;
  try {
    if (request.headers.get('content-type')?.includes('application/json')) {
      body = await request.json();
    } else {
      formSubmission = true;
      const form = await request.formData();
      const productId = form.get('productId');
      const seasonStartDate = form.get('seasonStartDate');
      body = {
        productId: typeof productId === 'string' ? productId.trim() : '',
        seasonStartDate:
          typeof seasonStartDate === 'string' && seasonStartDate.trim()
            ? seasonStartDate.trim()
            : undefined,
        competitionPressure: form.get('competitionPressure'),
        competitionReviewNote: form.get('competitionReviewNote'),
      };
    }
  } catch {
    return NextResponse.json(
      { error: 'Request must contain valid JSON or form data.' },
      { status: 400 },
    );
  }
  if (!isRecord(body) || typeof body.productId !== 'string' || !uuidPattern.test(body.productId)) {
    return NextResponse.json({ error: 'A valid productId is required.' }, { status: 400 });
  }
  if (body.seasonStartDate !== undefined && !validDate(body.seasonStartDate)) {
    return NextResponse.json(
      { error: 'seasonStartDate must use YYYY-MM-DD format.' },
      { status: 400 },
    );
  }
  const competitionPressure =
    body.competitionPressure === undefined ? 'unknown' : body.competitionPressure;
  const competitionReviewNote =
    typeof body.competitionReviewNote === 'string' ? body.competitionReviewNote.trim() : '';
  if (
    !isCompetitionPressure(competitionPressure) ||
    competitionReviewNote.length > 500 ||
    (competitionPressure !== 'unknown' && competitionReviewNote.length < 10)
  ) {
    return NextResponse.json(
      {
        error:
          'Provide a valid owner-reviewed competition pressure and a note of at least 10 characters.',
      },
      { status: 400 },
    );
  }

  const { data: product, error: productError } = await supabase
    .from('commerce_products')
    .select('id')
    .eq('id', body.productId)
    .eq('owner_id', user.id)
    .maybeSingle();
  if (productError)
    return NextResponse.json({ error: 'Product could not be loaded.' }, { status: 503 });
  if (!product) return NextResponse.json({ error: 'Product not found.' }, { status: 404 });

  const [
    { data: evidence, error: evidenceError },
    { data: scenario, error: scenarioError },
    { data: supplierOffers, error: supplierOffersError },
    { data: retailPriceRows, error: retailPriceError },
  ] = await Promise.all([
    supabase
      .from('commerce_research_evidence')
      .select('id,evidence_type,confidence,verification_status,observed_at,job_id')
      .eq('product_id', product.id)
      .eq('owner_id', user.id)
      .order('observed_at', { ascending: false })
      .limit(250),
    supabase
      .from('commerce_financial_scenarios')
      .select('id,supplier_offer_id,quote_verification_status,scenarios')
      .eq('product_id', product.id)
      .eq('owner_id', user.id)
      .order('calculated_at', { ascending: false })
      .limit(1)
      .maybeSingle(),
    supabase
      .from('commerce_supplier_offers')
      .select(
        'id,verification_status,source_url,quote_valid_until,commerce_suppliers(reliability_status)',
      )
      .eq('product_id', product.id)
      .eq('owner_id', user.id)
      .order('quoted_at', { ascending: false })
      .limit(100),
    supabase
      .from('commerce_retail_price_observations')
      .select(
        'id,retailer_name,source_url,currency,price,observed_at,verification_status,product_match_confirmed',
      )
      .eq('product_id', product.id)
      .eq('owner_id', user.id)
      .order('observed_at', { ascending: false })
      .limit(100),
  ]);
  const schemaError = evidenceError || scenarioError;
  if (schemaError) {
    return NextResponse.json(
      {
        error: missingSchema(schemaError)
          ? 'Apply the commerce research and decision-engine migrations before evaluating opportunities.'
          : 'Opportunity evidence could not be loaded.',
      },
      { status: missingSchema(schemaError) ? 409 : 503 },
    );
  }
  if (
    (supplierOffersError && !missingSchema(supplierOffersError)) ||
    (retailPriceError && !missingSchema(retailPriceError))
  ) {
    return NextResponse.json(
      { error: 'Supplier quote or retailer-price records could not be loaded.' },
      { status: 503 },
    );
  }

  const financial = scenario ? readExpectedEconomics(scenario.scenarios) : null;
  const today = new Date().toISOString().slice(0, 10);
  const linkedVerifiedQuote = (supplierOffers || []).find((offer) => {
    const supplier = Array.isArray(offer.commerce_suppliers)
      ? offer.commerce_suppliers[0]
      : offer.commerce_suppliers;
    return (
      offer.id === scenario?.supplier_offer_id &&
      offer.verification_status === 'verified' &&
      Boolean(offer.source_url) &&
      Boolean(offer.quote_valid_until) &&
      offer.quote_valid_until >= today &&
      supplier?.reliability_status === 'qualified'
    );
  });
  const recentVerifiedRetailPrices = (retailPriceRows || [])
    .filter((observation) => {
      const ageDays =
        (Date.now() - new Date(observation.observed_at).getTime()) / (1000 * 60 * 60 * 24);
      return (
        observation.verification_status === 'verified' &&
        observation.product_match_confirmed &&
        ageDays >= 0 &&
        ageDays <= 30
      );
    })
    .map((observation) => ({
      id: observation.id,
      retailerName: observation.retailer_name,
      sourceUrl: observation.source_url,
      currency: observation.currency,
      price: Number(observation.price),
      observedAt: observation.observed_at,
    }));
  const score = scoreOpportunity({
    evidence: (evidence || []).map((item) => ({
      id: item.id,
      evidenceType: item.evidence_type,
      confidence: item.confidence === null ? null : Number(item.confidence),
      verificationStatus: item.verification_status,
      observedAt: item.observed_at,
    })),
    verifiedRetailPriceObservations: recentVerifiedRetailPrices,
    hasVerifiedSupplierQuote:
      scenario?.quote_verification_status === 'verified' && Boolean(linkedVerifiedQuote),
    contributionMargin: financial?.margin ?? null,
    contributionProfitZar: financial?.profit ?? null,
    competitionPressure,
    competitionReviewNote,
    seasonStartDate: typeof body.seasonStartDate === 'string' ? body.seasonStartDate : null,
    today,
  });
  const latestEvidenceWithJob = (evidence || []).find((item) => item.job_id);
  const { data: assessmentId, error: saveError } = await supabase.rpc(
    'record_commerce_opportunity_assessment',
    {
      p_assessment: {
        owner_id: user.id,
        product_id: product.id,
        financial_scenario_id: scenario?.id || null,
        source_job_id: latestEvidenceWithJob?.job_id || null,
        score: score.score,
        confidence: score.confidence,
        recommendation: score.recommendation,
        score_breakdown: score.scoreBreakdown,
        rationale: score.rationale,
        evidence_ids: score.evidenceIds,
      },
    },
  );
  if (saveError) {
    return NextResponse.json(
      {
        error: missingSchema(saveError)
          ? 'Apply the commerce decision-engine migration before saving opportunity assessments.'
          : 'Opportunity assessment could not be saved.',
      },
      { status: missingSchema(saveError) ? 409 : 503 },
    );
  }

  if (formSubmission) {
    return NextResponse.redirect(
      new URL(`/commerce-intelligence/products/${product.id}?opportunity=assessed`, request.url),
      303,
    );
  }
  return NextResponse.json({ assessmentId, productId: product.id, ...score });
}
