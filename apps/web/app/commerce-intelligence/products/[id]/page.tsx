import Link from 'next/link';
import Image from 'next/image';
import { notFound } from 'next/navigation';
import CommerceSidebar from '@/components/commerce-sidebar';
import { isMissingSchemaColumn } from '@/lib/commerce-schema';
import { createServerSupabaseClient } from '@/lib/supabase/server';

type ScenarioView = {
  name: string;
  economics: {
    contributionProfitZar: number;
    contributionMargin: number | null;
    breakEvenPriceZar: number | null;
    suggestedSellingPriceZar: number | null;
  };
};

function isScenarioView(value: unknown): value is ScenarioView {
  if (!value || typeof value !== 'object') return false;
  const candidate = value as Partial<ScenarioView>;
  return (
    typeof candidate.name === 'string' &&
    Boolean(candidate.economics) &&
    typeof candidate.economics?.contributionProfitZar === 'number' &&
    (candidate.economics.contributionMargin === null ||
      typeof candidate.economics.contributionMargin === 'number') &&
    (candidate.economics.breakEvenPriceZar === null ||
      typeof candidate.economics.breakEvenPriceZar === 'number') &&
    (candidate.economics.suggestedSellingPriceZar === null ||
      typeof candidate.economics.suggestedSellingPriceZar === 'number')
  );
}

export default async function ProductDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ saved?: string; financial?: string; opportunity?: string }>;
}) {
  const { id } = await params;
  const query = await searchParams;
  const supabase = await createServerSupabaseClient();
  if (!supabase) return <main className="commerce-standalone">Supabase is not configured.</main>;
  const [
    { data: product },
    { data: evidence },
    { data: profit },
    { data: offers },
    { error: schemaError },
    { data: scenarios, error: scenariosError },
    { data: assessments, error: assessmentsError },
  ] = await Promise.all([
    supabase.from('commerce_products').select('*').eq('id', id).single(),
    supabase
      .from('commerce_research_evidence')
      .select('*')
      .eq('product_id', id)
      .order('observed_at', { ascending: false }),
    supabase
      .from('commerce_profit_estimates')
      .select('*')
      .eq('product_id', id)
      .order('calculated_at', { ascending: false })
      .limit(1),
    supabase
      .from('commerce_supplier_offers')
      .select('*')
      .eq('product_id', id)
      .order('quoted_at', { ascending: false }),
    supabase
      .from('commerce_products')
      .select(
        'target_audience,product_url,specifications,variants,acquisition_cost,acquisition_currency,stock_quantity,notes',
        { head: true },
      )
      .limit(0),
    supabase
      .from('commerce_financial_scenarios')
      .select('quote_verification_status,assumptions,scenarios,calculated_at')
      .eq('product_id', id)
      .order('calculated_at', { ascending: false })
      .limit(1),
    supabase
      .from('commerce_opportunity_assessments')
      .select('recommendation,score,confidence,rationale,created_at')
      .eq('product_id', id)
      .order('created_at', { ascending: false })
      .limit(1),
  ]);
  const foundationMissing = isMissingSchemaColumn(schemaError);
  if (!product) notFound();

  const estimate = profit?.[0];
  const latestScenario = scenarios?.[0];
  const scenarioViews: ScenarioView[] = Array.isArray(latestScenario?.scenarios)
    ? latestScenario.scenarios.filter(isScenarioView)
    : [];
  const opportunityRationale: string[] =
    Array.isArray(assessments?.[0]?.rationale)
      ? assessments[0].rationale.filter((item: unknown): item is string => typeof item === 'string')
      : [];
  const authorizedImage =
    product.image_url && product.image_rights_status === 'authorized' ? product.image_url : null;
  return (
    <main className="commerce-shell discovery-shell">
      <CommerceSidebar active="search" />
      <section className="commerce-content discovery-content discovery-detail">
        <header className="commerce-detail-header">
          <Link href="/commerce-intelligence">← Back to product search</Link>
          <span className="commerce-status">{product.lifecycle_status.replaceAll('_', ' ')}</span>
        </header>
        {query.saved === '1' && (
          <div className="commerce-alert commerce-success" role="status">
            Product record saved.
          </div>
        )}
        {query.financial === 'calculated' && (
          <div className="commerce-alert commerce-success" role="status">
            Financial scenarios and the expected profit estimate were saved.
          </div>
        )}
        {query.opportunity === 'assessed' && (
          <div className="commerce-alert commerce-success" role="status">
            Evidence-based opportunity assessment was saved.
          </div>
        )}
        <div className="commerce-detail-grid">
          <section className="commerce-detail-main">
            <div className="commerce-detail-title">
              <div className="commerce-product-image general large">
                {authorizedImage ? (
                  <Image src={authorizedImage} alt={product.name} fill unoptimized sizes="168px" />
                ) : (
                  <div className="commerce-image-pending">
                    <span aria-hidden="true">◇</span>
                    <small>
                      {product.image_rights_status === 'rejected'
                        ? 'Image rights rejected'
                        : product.image_url
                          ? 'Image rights need review'
                          : 'No authorized image'}
                    </small>
                  </div>
                )}
              </div>
              <div>
                <p>
                  {product.category || 'Category not specified'} · {product.market}
                </p>
                <h1>{product.name}</h1>
                <p>{product.description || 'No verified description recorded.'}</p>
                {product.target_audience && <p>Target audience: {product.target_audience}</p>}
                {product.product_url && (
                  <p>
                    Product page:{' '}
                    <a href={product.product_url} rel="noreferrer" target="_blank">
                      Open product URL ↗
                    </a>
                  </p>
                )}
                {product.image_source_url && (
                  <p>
                    Image source:{' '}
                    <a href={product.image_source_url} rel="noreferrer" target="_blank">
                      {product.image_source_name || 'View provenance'} ↗
                    </a>{' '}
                    · {product.image_rights_status?.replaceAll('_', ' ') || 'unverified'}
                  </p>
                )}
              </div>
            </div>
            <section className="commerce-panel commerce-product-editor">
              {schemaError && (
                <div className="commerce-alert" role="status">
                  {foundationMissing
                    ? 'Apply the commerce catalogue foundation migration before saving audience, product URL, specifications, variants, acquisition cost, stock, or notes.'
                    : 'Could not verify the catalogue schema. Extended product fields cannot be safely saved until the schema check succeeds.'}
                </div>
              )}
              <details>
                <summary>Edit product record</summary>
                <form
                  action="/api/commerce-intelligence/products"
                  className="commerce-form commerce-form-layout"
                  method="post"
                >
                  <input name="id" type="hidden" value={product.id} />
                  <label>
                    Product name
                    <input defaultValue={product.name} maxLength={240} name="name" required />
                  </label>
                  <label>
                    Category
                    <input defaultValue={product.category ?? ''} maxLength={120} name="category" />
                  </label>
                  <label>
                    Market
                    <input defaultValue={product.market} maxLength={80} name="market" required />
                  </label>
                  <label>
                    Lifecycle status
                    <select defaultValue={product.lifecycle_status} name="lifecycle_status">
                      {[
                        'discovered',
                        'research_pending',
                        'research_completed',
                        'opportunity_scored',
                        'viable',
                        'not_viable',
                        'watchlist',
                        'awaiting_approval',
                        'sourcing',
                        'inventory_received',
                        'listing_prepared',
                        'published',
                        'rejected',
                      ].map((status) => (
                        <option key={status} value={status}>
                          {status.replaceAll('_', ' ')}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label>
                    Research source URL
                    <input
                      defaultValue={product.source_url ?? ''}
                      maxLength={2000}
                      name="source_url"
                      type="url"
                    />
                  </label>
                  <label>
                    Public product URL
                    <input
                      defaultValue={product.product_url ?? ''}
                      maxLength={2000}
                      name="product_url"
                      type="url"
                    />
                  </label>
                  <label>
                    Target audience
                    <input
                      defaultValue={product.target_audience ?? ''}
                      maxLength={500}
                      name="target_audience"
                    />
                  </label>
                  <label>
                    Description
                    <textarea
                      defaultValue={product.description ?? ''}
                      maxLength={4000}
                      name="description"
                    />
                  </label>
                  <label>
                    Acquisition cost
                    <input
                      defaultValue={product.acquisition_cost ?? ''}
                      min="0"
                      name="acquisition_cost"
                      step="0.01"
                      type="number"
                    />
                  </label>
                  <label>
                    Acquisition currency
                    <input
                      defaultValue={product.acquisition_currency ?? 'ZAR'}
                      maxLength={3}
                      name="acquisition_currency"
                      required
                    />
                  </label>
                  <label>
                    Intended selling price (ZAR)
                    <input
                      defaultValue={product.selling_price_zar ?? ''}
                      min="0"
                      name="selling_price_zar"
                      step="0.01"
                      type="number"
                    />
                  </label>
                  <label>
                    Current stock
                    <input
                      defaultValue={product.stock_quantity ?? ''}
                      min="0"
                      name="stock_quantity"
                      step="1"
                      type="number"
                    />
                  </label>
                  <label>
                    Product image URL
                    <input
                      defaultValue={product.image_url ?? ''}
                      maxLength={2000}
                      name="image_url"
                      type="url"
                    />
                  </label>
                  <label>
                    Image source URL
                    <input
                      defaultValue={product.image_source_url ?? ''}
                      maxLength={2000}
                      name="image_source_url"
                      type="url"
                    />
                  </label>
                  <label>
                    Image source name
                    <input
                      defaultValue={product.image_source_name ?? ''}
                      maxLength={240}
                      name="image_source_name"
                    />
                  </label>
                  <label>
                    Image use-rights status
                    <select
                      defaultValue={product.image_rights_status ?? 'unverified'}
                      name="image_rights_status"
                    >
                      {['unverified', 'authorized', 'review_required', 'rejected'].map((status) => (
                        <option key={status} value={status}>
                          {status.replaceAll('_', ' ')}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label>
                    Specifications (JSON object)
                    <textarea
                      defaultValue={JSON.stringify(product.specifications ?? {}, null, 2)}
                      name="specifications"
                    />
                  </label>
                  <label>
                    Variants (JSON array)
                    <textarea
                      defaultValue={JSON.stringify(product.variants ?? [], null, 2)}
                      name="variants"
                    />
                  </label>
                  <label>
                    Notes
                    <textarea defaultValue={product.notes ?? ''} maxLength={4000} name="notes" />
                  </label>
                  <button className="commerce-primary" type="submit">
                    Save product changes
                  </button>
                </form>
              </details>
            </section>
            <section className="commerce-panel">
              <div className="commerce-panel-heading">
                <div>
                  <p>COMMERCIAL VIEW</p>
                  <h2>Evidence and profitability</h2>
                </div>
              </div>
              {estimate ? (
                <div className="commerce-profit-grid">
                  <article>
                    <span>Estimated contribution</span>
                    <strong>R {Number(estimate.contribution_zar).toFixed(2)}</strong>
                  </article>
                  <article>
                    <span>Contribution margin</span>
                    <strong>{(Number(estimate.contribution_margin) * 100).toFixed(1)}%</strong>
                  </article>
                  <article>
                    <span>Selling price</span>
                    <strong>R {Number(estimate.selling_price_zar).toFixed(2)}</strong>
                  </article>
                </div>
              ) : (
                <div className="commerce-empty compact">
                  <p>No deterministic profit estimate has been recorded.</p>
                </div>
              )}
              {scenariosError && (
                <p className="commerce-form-note">
                  Apply the commerce decision-engine migration to save financial scenarios.
                </p>
              )}
              {scenarioViews.length > 0 && (
                <div className="commerce-profit-grid">
                  {scenarioViews.map((scenario) => (
                    <article key={scenario.name}>
                      <span>{scenario.name} contribution</span>
                      <strong>
                        R {scenario.economics.contributionProfitZar.toFixed(2)} ·{' '}
                        {scenario.economics.contributionMargin === null
                          ? 'Margin unavailable'
                          : `${(scenario.economics.contributionMargin * 100).toFixed(1)}%`}
                      </strong>
                      <small>
                        Break-even:{' '}
                        {scenario.economics.breakEvenPriceZar === null
                          ? 'unavailable'
                          : `R ${scenario.economics.breakEvenPriceZar.toFixed(2)}`}
                      </small>
                    </article>
                  ))}
                </div>
              )}
              <details className="commerce-product-editor">
                <summary>Calculate financial scenarios</summary>
                <form
                  action="/api/commerce-intelligence/financial-scenarios"
                  className="commerce-form commerce-form-layout"
                  method="post"
                >
                  <input name="productId" type="hidden" value={product.id} />
                  <label>
                    Supplier quote (optional)
                    <select defaultValue="" name="supplierOfferId">
                      <option value="">Use the manual supplier cost below</option>
                      {(offers || []).map((offer) => (
                        <option key={offer.id} value={offer.id}>
                          {offer.currency} {Number(offer.unit_price).toFixed(2)} ·{' '}
                          {offer.verification_status} ·{' '}
                          {new Date(offer.quoted_at).toLocaleDateString('en-ZA')}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label>
                    Supplier cost per unit
                    <input
                      defaultValue={product.acquisition_cost ?? ''}
                      min="0"
                      name="supplierCost"
                      placeholder="Required if no quote or product cost is saved"
                      step="0.01"
                      type="number"
                    />
                  </label>
                  <label>
                    Supplier currency
                    <input
                      defaultValue={product.acquisition_currency ?? 'ZAR'}
                      maxLength={3}
                      name="supplierCurrency"
                      required
                    />
                  </label>
                  <label>
                    ZAR per supplier-currency unit
                    <input
                      defaultValue={product.acquisition_currency === 'ZAR' ? '1' : ''}
                      min="0.000001"
                      name="exchangeRateZarPerUnit"
                      step="0.000001"
                      type="number"
                    />
                  </label>
                  <label>
                    Selling price (ZAR)
                    <input
                      defaultValue={product.selling_price_zar ?? ''}
                      min="0.01"
                      name="sellingPriceZar"
                      required
                      step="0.01"
                      type="number"
                    />
                  </label>
                  <label>
                    Quoted shipping allocation units (optional)
                    <input
                      min="1"
                      name="shippingAllocationUnits"
                      step="1"
                      type="number"
                    />
                  </label>
                  <label>
                    International shipping per unit (ZAR, if not using quote freight)
                    <input
                      min="0"
                      name="internationalShippingZar"
                      step="0.01"
                      type="number"
                    />
                  </label>
                  <label>
                    Insurance per unit (ZAR)
                    <input min="0" name="insuranceZar" required step="0.01" type="number" />
                  </label>
                  <label>
                    Customs duty rate (%)
                    <input
                      min="0"
                      max="100"
                      name="customsDutyPercent"
                      required
                      step="0.01"
                      type="number"
                    />
                  </label>
                  <label>
                    VAT rate (%)
                    <input
                      min="0"
                      max="99.99"
                      name="vatRatePercent"
                      required
                      step="0.01"
                      type="number"
                    />
                  </label>
                  <label>
                    VAT registered?
                    <select defaultValue="" name="vatRegistered" required>
                      <option disabled value="">
                        Select
                      </option>
                      <option value="true">Yes</option>
                      <option value="false">No</option>
                    </select>
                  </label>
                  <label>
                    Import VAT recoverable?
                    <select defaultValue="" name="importVatRecoverable" required>
                      <option disabled value="">
                        Select
                      </option>
                      <option value="true">Yes</option>
                      <option value="false">No</option>
                    </select>
                  </label>
                  <label>
                    Selling price includes VAT?
                    <select defaultValue="" name="sellingPriceIncludesVat" required>
                      <option disabled value="">
                        Select
                      </option>
                      <option value="true">Yes</option>
                      <option value="false">No</option>
                    </select>
                  </label>
                  <label>
                    Clearing per unit (ZAR)
                    <input min="0" name="clearingZar" required step="0.01" type="number" />
                  </label>
                  <label>
                    Local transport per unit (ZAR)
                    <input min="0" name="localTransportZar" required step="0.01" type="number" />
                  </label>
                  <label>
                    Packaging per unit (ZAR)
                    <input min="0" name="packagingZar" required step="0.01" type="number" />
                  </label>
                  <label>
                    Fulfilment per unit (ZAR)
                    <input min="0" name="fulfilmentZar" required step="0.01" type="number" />
                  </label>
                  <label>
                    Other variable cost per unit (ZAR)
                    <input min="0" name="otherVariableCostZar" required step="0.01" type="number" />
                  </label>
                  <label>
                    Marketplace fee (%)
                    <input
                      min="0"
                      max="100"
                      name="marketplaceFeePercent"
                      required
                      step="0.01"
                      type="number"
                    />
                  </label>
                  <label>
                    Advertising allowance (%)
                    <input
                      min="0"
                      max="100"
                      name="advertisingPercent"
                      required
                      step="0.01"
                      type="number"
                    />
                  </label>
                  <label>
                    Returns allowance (%)
                    <input
                      min="0"
                      max="100"
                      name="returnsPercent"
                      required
                      step="0.01"
                      type="number"
                    />
                  </label>
                  <label>
                    Target contribution margin (%)
                    <input
                      defaultValue="20"
                      min="0"
                      max="99.99"
                      name="targetContributionMarginPercent"
                      required
                      step="0.01"
                      type="number"
                    />
                  </label>
                  <p className="commerce-form-note">
                    Enter every cost and rate explicitly. Quote currency conversion is an owner
                    supplied assumption; scenario adjustments are labelled planning assumptions.
                    Use zero only where a cost or fee does not apply.
                  </p>
                  <button
                    className="commerce-primary"
                    disabled={foundationMissing || Boolean(scenariosError)}
                    type="submit"
                  >
                    Calculate and save scenarios
                  </button>
                </form>
              </details>
              <details className="commerce-product-editor">
                <summary>Score opportunity</summary>
                <form
                  action="/api/commerce-intelligence/opportunities/evaluate"
                  className="commerce-form commerce-form-layout"
                  method="post"
                >
                  <input name="productId" type="hidden" value={product.id} />
                  <label>
                    Upcoming seasonal event start date (optional)
                    <input name="seasonStartDate" type="date" />
                  </label>
                  <label>
                    Competition pressure from owner review
                    <select defaultValue="unknown" name="competitionPressure" required>
                      <option value="unknown">Not assessed</option>
                      <option value="low">Low</option>
                      <option value="moderate">Moderate</option>
                      <option value="high">High</option>
                    </select>
                  </label>
                  <label>
                    Competition review note (required unless not assessed)
                    <textarea
                      maxLength={500}
                      minLength={10}
                      name="competitionReviewNote"
                      placeholder="Summarize what you reviewed. This remains an owner assessment."
                    />
                  </label>
                  <p className="commerce-form-note">
                    Launch recommendations require positive economics, verified supplier pricing,
                    and verified demand and retailer-price evidence. Missing data lowers the
                    recommendation; it is never filled with estimates.
                  </p>
                  <button
                    className="commerce-primary"
                    disabled={Boolean(assessmentsError)}
                    type="submit"
                  >
                    Evaluate saved evidence and economics
                  </button>
                </form>
              </details>
              {latestScenario && (
                <p className="commerce-form-note">
                  Latest supplier-price status: {latestScenario.quote_verification_status}. Financial
                  scenario saved {new Date(latestScenario.calculated_at).toLocaleString('en-ZA')}.
                </p>
              )}
              {assessmentsError && (
                <p className="commerce-form-note">
                  Apply the commerce decision-engine migration to save opportunity assessments.
                </p>
              )}
              {assessments?.[0] && (
                <div className="commerce-opportunity-assessment">
                  <strong>
                    {assessments[0].recommendation.replaceAll('_', ' ')} ·{' '}
                    {Number(assessments[0].score).toFixed(0)}/100
                  </strong>
                  {opportunityRationale.map((item, index) => (
                      <p key={`${index}-${item}`}>{item}</p>
                    ))}
                </div>
              )}
              {evidence?.length ? (
                <div className="commerce-evidence">
                  {evidence.map((item) => (
                    <article key={item.id}>
                      <div>
                        <strong>{item.source_name}</strong>
                        <small>
                          {item.source_type} · {item.geography || 'Geography not specified'}
                        </small>
                      </div>
                      <p>{item.observation}</p>
                      <span>
                        {item.confidence == null
                          ? 'Confidence pending'
                          : `${item.confidence}% confidence`}
                      </span>
                    </article>
                  ))}
                </div>
              ) : (
                <div className="commerce-empty compact">
                  <p>No evidence observations have been recorded.</p>
                </div>
              )}
            </section>
          </section>
          <aside className="commerce-detail-aside">
            <section className="commerce-panel">
              <p>OPPORTUNITY SCORE</p>
              <strong className="commerce-score">
                {product.opportunity_score == null ? '—' : product.opportunity_score}
              </strong>
              <small>
                {product.confidence_score == null
                  ? 'Confidence pending'
                  : `${product.confidence_score}% confidence`}
              </small>
            </section>
            <section className="commerce-panel">
              <div className="commerce-panel-heading">
                <div>
                  <p>SUPPLIER OFFERS</p>
                  <h2>Verified sourcing</h2>
                </div>
              </div>
              {offers?.length ? (
                offers.map((offer) => (
                  <div className="commerce-offer" key={offer.id}>
                    <strong>
                      {offer.currency} {Number(offer.unit_price).toFixed(2)}
                    </strong>
                    <small>
                      {offer.verification_status} ·{' '}
                      {offer.lead_time_days == null
                        ? 'Lead time pending'
                        : `${offer.lead_time_days} days`}
                    </small>
                  </div>
                ))
              ) : (
                <div className="commerce-empty compact">
                  <p>No supplier offers recorded.</p>
                </div>
              )}
            </section>
          </aside>
        </div>
      </section>
    </main>
  );
}
