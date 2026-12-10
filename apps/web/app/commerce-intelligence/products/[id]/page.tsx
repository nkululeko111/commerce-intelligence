import Link from 'next/link';
import Image from 'next/image';
import { headers } from 'next/headers';
import { notFound } from 'next/navigation';
import CommerceSidebar from '@/components/commerce-sidebar';
import PublicProductPage from '@/components/public-product-page';
import ProductSalesTools from '@/components/product-sales-tools';
import ProductImageSearch from '@/components/product-image-search';
import { isFinanceInputs } from '@/lib/commerce-intelligence/finance';
import {
  getConceptImage,
  getListingPackage,
  getProductDevelopment,
} from '@/lib/commerce-intelligence/product-package';
import { isMissingSchemaColumn } from '@/lib/commerce-schema';
import {
  getProductPageReadiness,
  getPublicProductPageUrl,
  type PublicProductPageData,
} from '@/lib/commerce-intelligence/public-product';
import { createServerSupabaseClient } from '@/lib/supabase/server';

type ScenarioView = {
  name: string;
  economics: {
    supplierCostZar: number;
    customsDutyZar: number;
    importVatZar: number;
    landedCostZar: number;
    netSalesZar: number;
    outputVatZar: number;
    marketplaceFeesZar: number;
    advertisingZar: number;
    returnsAllowanceZar: number;
    grossProfitZar: number;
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
    typeof candidate.economics?.supplierCostZar === 'number' &&
    typeof candidate.economics?.customsDutyZar === 'number' &&
    typeof candidate.economics?.importVatZar === 'number' &&
    typeof candidate.economics?.landedCostZar === 'number' &&
    typeof candidate.economics?.netSalesZar === 'number' &&
    typeof candidate.economics?.outputVatZar === 'number' &&
    typeof candidate.economics?.marketplaceFeesZar === 'number' &&
    typeof candidate.economics?.advertisingZar === 'number' &&
    typeof candidate.economics?.returnsAllowanceZar === 'number' &&
    typeof candidate.economics?.grossProfitZar === 'number' &&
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
  searchParams: Promise<{
    saved?: string;
    financial?: string;
    opportunity?: string;
    publicPage?: string;
    amazon?: string;
    retail?: string;
    package?: string;
    concept?: string;
    approval?: string;
    missing?: string;
  }>;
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
    { data: publicPage, error: publicPageError },
    { data: amazonSubmission, error: amazonSubmissionError },
    { data: retailerPrices, error: retailerPricesError },
    { data: listingApproval, error: listingApprovalError },
    { data: generalApproval, error: generalApprovalError },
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
      .select('*, commerce_suppliers(name,country,website,contact,reliability_status)')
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
      .select('quote_verification_status,inputs,assumptions,scenarios,calculated_at')
      .eq('product_id', id)
      .order('calculated_at', { ascending: false })
      .limit(1),
    supabase
      .from('commerce_opportunity_assessments')
      .select('recommendation,score,confidence,rationale,created_at')
      .eq('product_id', id)
      .order('created_at', { ascending: false })
      .limit(1),
    supabase
      .from('commerce_product_pages')
      .select('id,slug,is_published,public_access_url,public_access_checked_at,published_at')
      .eq('product_id', id)
      .maybeSingle(),
    supabase
      .from('commerce_amazon_listing_submissions')
      .select('*')
      .eq('product_id', id)
      .maybeSingle(),
    supabase
      .from('commerce_retail_price_observations')
      .select('*')
      .eq('product_id', id)
      .order('observed_at', { ascending: false })
      .limit(100),
    supabase
      .from('commerce_approval_requests')
      .select('id,status,decision_notes,created_at,decided_at')
      .eq('product_id', id)
      .eq('action_type', 'publish_listing')
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle(),
    supabase
      .from('commerce_approval_requests')
      .select('id,status,decision_notes,created_at,decided_at')
      .eq('product_id', id)
      .eq('action_type', 'approve_product')
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle(),
  ]);
  const foundationMissing = isMissingSchemaColumn(schemaError);
  if (!product) notFound();

  const estimate = profit?.[0];
  const latestScenario = scenarios?.[0];
  const scenarioViews: ScenarioView[] = Array.isArray(latestScenario?.scenarios)
    ? latestScenario.scenarios.filter(isScenarioView)
    : [];
  const expectedScenario = scenarioViews.find((scenario) => scenario.name === 'expected');
  const opportunityRationale: string[] = Array.isArray(assessments?.[0]?.rationale)
    ? assessments[0].rationale.filter((item: unknown): item is string => typeof item === 'string')
    : [];
  const listingPackage = getListingPackage(product.specifications);
  const conceptImage = getConceptImage(product.specifications);
  const productDevelopment = getProductDevelopment(product.specifications);
  const financeInputs = isFinanceInputs(latestScenario?.inputs) ? latestScenario.inputs : null;
  const financeAssumptions = Array.isArray(latestScenario?.assumptions)
    ? latestScenario.assumptions.filter((item: unknown): item is string => typeof item === 'string')
    : [];
  const identitySpecifications =
    product.specifications &&
    typeof product.specifications === 'object' &&
    !Array.isArray(product.specifications)
      ? Object.entries(product.specifications).filter(
          ([key]) => key !== 'listingPackage' && key !== 'conceptImage',
        )
      : [];
  let amazonEvents: {
    id: string;
    previous_status: string | null;
    new_status: string;
    note: string;
    seller_central_reference: string | null;
    created_at: string;
  }[] = [];
  let amazonEventsError: { code?: string } | null = null;
  if (amazonSubmission?.id) {
    const result = await supabase
      .from('commerce_amazon_listing_events')
      .select('id,previous_status,new_status,note,seller_central_reference,created_at')
      .eq('submission_id', amazonSubmission.id)
      .order('created_at', { ascending: false });
    amazonEvents = result.data ?? [];
    amazonEventsError = result.error;
  }
  const authorizedImage =
    product.image_url && product.image_rights_status === 'authorized' ? product.image_url : null;
  const displayImage =
    authorizedImage ??
    (product.image_rights_status !== 'rejected' && product.image_url ? product.image_url : null) ??
    conceptImage?.url ??
    null;
  const displayImageIsConcept = !authorizedImage && !product.image_url && Boolean(conceptImage);
  const productPageMissing = getProductPageReadiness(product);
  const quoteDate = new Date().toISOString().slice(0, 10);
  const comparisonOffersByCurrency = new Map<string, typeof offers>();
  for (const offer of offers ?? []) {
    const supplier = Array.isArray(offer.commerce_suppliers)
      ? offer.commerce_suppliers[0]
      : offer.commerce_suppliers;
    const validUntil = offer.quote_valid_until as string | null;
    if (
      offer.verification_status !== 'verified' ||
      !offer.source_url ||
      !validUntil ||
      validUntil < quoteDate ||
      supplier?.reliability_status !== 'qualified'
    ) {
      continue;
    }
    comparisonOffersByCurrency.set(offer.currency, [
      ...(comparisonOffersByCurrency.get(offer.currency) ?? []),
      offer,
    ]);
  }
  const comparableRetailPrices = (retailerPrices ?? []).filter((observation) => {
    const ageDays =
      (Date.now() - new Date(observation.observed_at).getTime()) / (1000 * 60 * 60 * 24);
    return (
      observation.verification_status === 'verified' &&
      observation.product_match_confirmed &&
      ageDays >= 0 &&
      ageDays <= 30
    );
  });
  const previewProduct: PublicProductPageData = {
    name: product.name,
    description: product.description ?? '',
    category: product.category ?? '',
    market: product.market,
    targetAudience: product.target_audience ?? null,
    specifications:
      product.specifications && typeof product.specifications === 'object'
        ? Object.fromEntries(
            Object.entries(product.specifications).filter(
              ([key]) =>
                key !== 'listingPackage' && key !== 'conceptImage' && key !== 'productDevelopment',
            ),
          )
        : {},
    variants: Array.isArray(product.variants) ? product.variants : [],
    sellingPriceZar: Number(product.selling_price_zar) || 0,
    imageUrl: authorizedImage ?? '',
  };
  const requestHeaders = await headers();
  const requestProtocol = (requestHeaders.get('x-forwarded-proto') ?? 'https').split(',')[0].trim();
  const requestHost = (requestHeaders.get('x-forwarded-host') ?? requestHeaders.get('host') ?? '')
    .split(',')[0]
    .trim();
  let publicProductUrl: string | null = null;
  let publicProductUrlError = false;
  if (publicPage?.slug && requestHost) {
    try {
      publicProductUrl = getPublicProductPageUrl(
        publicPage.slug,
        `${requestProtocol}://${requestHost}`,
      );
    } catch {
      publicProductUrlError = true;
    }
  }
  const hasCurrentListingApproval = Boolean(
    publicPage?.published_at &&
    listingApproval?.status === 'approved' &&
    listingApproval.decided_at &&
    new Date(listingApproval.decided_at).getTime() >= new Date(publicPage.published_at).getTime(),
  );
  const hasCurrentPublicAccess = Boolean(
    publicProductUrl &&
    publicPage?.public_access_url === publicProductUrl &&
    publicPage.public_access_checked_at &&
    Date.now() - new Date(publicPage.public_access_checked_at).getTime() >= 0 &&
    Date.now() - new Date(publicPage.public_access_checked_at).getTime() <= 24 * 60 * 60 * 1000,
  );
  const outstandingInformation = [
    !product.category ? 'Product category' : null,
    !product.description ? 'Product description' : null,
    !product.target_audience ? 'Target customer' : null,
    identitySpecifications.length === 0 ? 'Specifications or features' : null,
    !Array.isArray(product.variants) || product.variants.length === 0 ? 'Product variations' : null,
    !displayImage ? 'Authorized product image or AI concept image' : null,
    !evidence?.length ? 'Market evidence' : null,
    !offers?.length ? 'Supplier offer or quotation' : null,
    !latestScenario ? 'Financial scenario' : null,
    !listingPackage ? 'Listing-ready package' : null,
  ].filter((item): item is string => Boolean(item));
  const decisionLabel =
    generalApproval?.status === 'approved'
      ? outstandingInformation.length === 0
        ? 'Ready to sell'
        : 'Approved - completeness pending'
      : generalApproval?.status === 'rejected'
        ? 'Reject'
        : assessments?.[0]?.recommendation === 'reject'
          ? 'Reject'
          : assessments?.[0]?.recommendation === 'launch_first'
            ? 'Approve'
            : 'Investigate further';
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
        {query.package === 'saved' && (
          <div className="commerce-alert commerce-success" role="status">
            Listing-ready package saved.
          </div>
        )}
        {query.concept === 'saved' && (
          <div className="commerce-alert commerce-success" role="status">
            AI concept image saved and labelled as a concept.
          </div>
        )}
        {query.approval === 'requested' && (
          <div className="commerce-alert commerce-success" role="status">
            Product approval request created.
          </div>
        )}
        {query.approval === 'pending' && (
          <div className="commerce-alert" role="status">
            Product approval is already pending.
          </div>
        )}
        {query.approval === 'missing' && (
          <div className="commerce-alert" role="alert">
            Product approval blocked. Missing: {query.missing || 'critical product information'}.
          </div>
        )}
        {query.amazon && (
          <div className="commerce-alert commerce-success" role="status">
            {query.amazon === 'approval_requested'
              ? 'Listing-preparation approval request saved.'
              : query.amazon === 'approval_pending'
                ? 'Listing-preparation approval is already pending.'
                : query.amazon === 'approval_approved'
                  ? 'Listing-preparation approval is already recorded.'
                  : `Amazon Seller Central status recorded: ${query.amazon.replaceAll('_', ' ')}.`}
          </div>
        )}
        <div className="commerce-detail-grid">
          <section className="commerce-detail-main">
            <div className="commerce-detail-title">
              <div className="commerce-product-image general large">
                {displayImage ? (
                  <Image
                    src={displayImage}
                    alt={
                      displayImageIsConcept
                        ? `${product.name} - AI-generated concept`
                        : product.name
                    }
                    fill
                    unoptimized
                    sizes="168px"
                  />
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
                {displayImageIsConcept && (
                  <p>
                    <strong>AI-generated concept image.</strong> This is not an actual product
                    photograph.
                    {conceptImage?.note ? ` ${conceptImage.note}` : ''}
                    {conceptImage?.sourceUrl && (
                      <>
                        {' '}
                        <a href={conceptImage.sourceUrl} rel="noreferrer" target="_blank">
                          {conceptImage.sourceName || 'Concept source'} ↗
                        </a>
                      </>
                    )}
                  </p>
                )}
              </div>
            </div>
            <section className="commerce-panel">
              <div className="commerce-panel-heading">
                <div>
                  <p>PRODUCT IDENTITY</p>
                  <h2>Features, specifications and variations</h2>
                </div>
              </div>
              <dl className="commerce-connection-status">
                <div>
                  <dt>Target customer</dt>
                  <dd>{product.target_audience || 'Not recorded'}</dd>
                </div>
                <div>
                  <dt>Intended use</dt>
                  <dd>{listingPackage?.intendedUse || 'Not recorded'}</dd>
                </div>
              </dl>
              {identitySpecifications.length > 0 ? (
                <div className="commerce-evidence">
                  {identitySpecifications.map(([key, value]) => (
                    <article key={key}>
                      <strong>{key}</strong>
                      <p>{typeof value === 'string' ? value : JSON.stringify(value, null, 2)}</p>
                    </article>
                  ))}
                </div>
              ) : (
                <p className="commerce-form-note">
                  Specifications and features are missing. Add them in the product editor.
                </p>
              )}
              {Array.isArray(product.variants) && product.variants.length > 0 ? (
                <div className="commerce-evidence">
                  {product.variants.map((variant: unknown, index: number) => (
                    <article key={`${index}-${JSON.stringify(variant)}`}>
                      <strong>Variation {index + 1}</strong>
                      <p>{JSON.stringify(variant, null, 2)}</p>
                    </article>
                  ))}
                </div>
              ) : (
                <p className="commerce-form-note">
                  Product variations are missing. Add them in the product editor.
                </p>
              )}
            </section>
            <section className="commerce-panel">
              <div className="commerce-panel-heading">
                <div>
                  <p>PRODUCT DEVELOPMENT</p>
                  <h2>Differentiation and AI proposal</h2>
                </div>
              </div>
              {productDevelopment ? (
                <div className="commerce-evidence">
                  <article>
                    <strong>{productDevelopment.name}</strong>
                    <p>{productDevelopment.description}</p>
                    {productDevelopment.features.length > 0 && (
                      <p>
                        <strong>Features:</strong> {productDevelopment.features.join(', ')}
                      </p>
                    )}
                    <p>
                      <strong>Target customer:</strong> {productDevelopment.targetAudience}
                    </p>
                    <p>
                      <strong>Intended use:</strong> {productDevelopment.intendedUse}
                    </p>
                    <p>
                      <strong>Differentiation proposal:</strong>{' '}
                      {productDevelopment.differentiation}
                    </p>
                    <p>
                      <strong>Concept image brief:</strong> {productDevelopment.imageBrief}
                    </p>
                    <small>{productDevelopment.confidence}% proposal confidence</small>
                    {productDevelopment.missingInformation.length > 0 && (
                      <p>
                        <strong>Missing information:</strong>{' '}
                        {productDevelopment.missingInformation.join('; ')}
                      </p>
                    )}
                    {productDevelopment.risks.length > 0 && (
                      <p>
                        <strong>Risks:</strong> {productDevelopment.risks.join('; ')}
                      </p>
                    )}
                  </article>
                </div>
              ) : (
                <p className="commerce-form-note">
                  No saved development proposal. Queue product-specific research to generate one
                  with Groq.
                </p>
              )}
            </section>
            <section className="commerce-panel">
              <div className="commerce-panel-heading">
                <div>
                  <p>SELLING PACKAGE</p>
                  <h2>Listing-ready content</h2>
                </div>
              </div>
              {listingPackage ? (
                <div className="commerce-evidence">
                  <article>
                    <strong>{listingPackage.title}</strong>
                    <p>{listingPackage.description}</p>
                    {listingPackage.keySellingPoints.length > 0 && (
                      <ul>
                        {listingPackage.keySellingPoints.map((point) => (
                          <li key={point}>{point}</li>
                        ))}
                      </ul>
                    )}
                    <small>
                      {listingPackage.category}
                      {listingPackage.suggestedPriceZar !== null &&
                        ` · Suggested price R ${listingPackage.suggestedPriceZar.toFixed(2)}`}
                    </small>
                    {listingPackage.keywords.length > 0 && (
                      <p>Keywords: {listingPackage.keywords.join(', ')}</p>
                    )}
                    {listingPackage.specifications && (
                      <p>Listing specifications: {listingPackage.specifications}</p>
                    )}
                    {listingPackage.listingContent && <p>{listingPackage.listingContent}</p>}
                  </article>
                </div>
              ) : (
                <p className="commerce-form-note">
                  Listing-ready content is missing. Complete the package below before approval.
                </p>
              )}
              <details className="commerce-product-editor">
                <summary>
                  {listingPackage ? 'Edit listing package' : 'Create listing package'}
                </summary>
                <form
                  action="/api/commerce-intelligence/products"
                  className="commerce-form commerce-form-layout"
                  method="post"
                >
                  <input name="action" type="hidden" value="save_listing_package" />
                  <input name="productId" type="hidden" value={product.id} />
                  <label>
                    Sales title
                    <input
                      defaultValue={listingPackage?.title ?? product.name}
                      maxLength={240}
                      name="title"
                      required
                    />
                  </label>
                  <label>
                    Compelling product description
                    <textarea
                      defaultValue={listingPackage?.description ?? product.description ?? ''}
                      maxLength={4000}
                      name="description"
                      required
                    />
                  </label>
                  <label>
                    Key selling points (one per line)
                    <textarea
                      defaultValue={listingPackage?.keySellingPoints.join('\n') ?? ''}
                      name="keySellingPoints"
                    />
                  </label>
                  <label>
                    Listing specifications
                    <textarea
                      defaultValue={listingPackage?.specifications ?? ''}
                      maxLength={4000}
                      name="specifications"
                    />
                  </label>
                  <label>
                    Keywords (comma-separated)
                    <input
                      defaultValue={listingPackage?.keywords.join(', ') ?? ''}
                      name="keywords"
                    />
                  </label>
                  <label>
                    Listing category
                    <input
                      defaultValue={listingPackage?.category ?? product.category ?? ''}
                      maxLength={120}
                      name="category"
                      required
                    />
                  </label>
                  <label>
                    Suggested price (ZAR)
                    <input
                      defaultValue={listingPackage?.suggestedPriceZar ?? ''}
                      min="0.01"
                      name="suggestedPriceZar"
                      step="0.01"
                      type="number"
                    />
                  </label>
                  <label>
                    Intended use
                    <input
                      defaultValue={listingPackage?.intendedUse ?? ''}
                      maxLength={500}
                      name="intendedUse"
                    />
                  </label>
                  <label>
                    Listing-ready content
                    <textarea
                      defaultValue={listingPackage?.listingContent ?? ''}
                      maxLength={12000}
                      name="listingContent"
                    />
                  </label>
                  <button className="commerce-primary" type="submit">
                    Save listing package
                  </button>
                </form>
              </details>
            </section>
            <section className="commerce-panel">
              <div className="commerce-panel-heading">
                <div>
                  <p>PRODUCT IMAGES</p>
                  <h2>Actual image or AI concept</h2>
                </div>
              </div>
              <p className="commerce-form-note">
                Search results are not evidence of reuse permission. Prefer supplier or
                permission-clearly-labelled sources and review rights before publication.
              </p>
              <ProductImageSearch
                productId={product.id}
                productName={product.name}
                category={listingPackage?.category || product.category || ''}
                keywords={listingPackage?.keywords || []}
                imageUrl={product.image_url}
                imageSourceName={product.image_source_name}
                imageSourceUrl={product.image_source_url}
              />
              <details className="commerce-product-editor">
                <summary>{conceptImage ? 'Edit concept image' : 'Add concept image URL'}</summary>
                <form
                  action="/api/commerce-intelligence/products"
                  className="commerce-form commerce-form-layout"
                  method="post"
                >
                  <input name="action" type="hidden" value="save_concept_image" />
                  <input name="productId" type="hidden" value={product.id} />
                  <label>
                    AI concept image URL
                    <input
                      defaultValue={conceptImage?.url ?? ''}
                      maxLength={2000}
                      name="conceptImageUrl"
                      required
                      type="url"
                    />
                  </label>
                  <label>
                    Concept label or note
                    <input
                      defaultValue={conceptImage?.note ?? 'AI-generated concept only.'}
                      maxLength={1000}
                      name="conceptImageNote"
                    />
                  </label>
                  <label>
                    Generator or source name
                    <input
                      defaultValue={conceptImage?.sourceName ?? ''}
                      maxLength={240}
                      name="conceptImageSourceName"
                    />
                  </label>
                  <label>
                    Generator or source URL
                    <input
                      defaultValue={conceptImage?.sourceUrl ?? ''}
                      maxLength={2000}
                      name="conceptImageSourceUrl"
                      type="url"
                    />
                  </label>
                  <button className="commerce-primary" type="submit">
                    Save concept image
                  </button>
                </form>
              </details>
            </section>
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
            <section className="commerce-panel commerce-public-workflows">
              <div className="commerce-panel-heading">
                <div>
                  <p>PUBLIC PRODUCT PAGE</p>
                  <h2>Preview and publish</h2>
                </div>
              </div>
              {query.publicPage === 'published' && (
                <div className="commerce-alert commerce-success" role="status">
                  Public product page published.
                </div>
              )}
              {query.publicPage === 'unpublished' && (
                <div className="commerce-alert commerce-success" role="status">
                  Public product page unpublished.
                </div>
              )}
              {query.publicPage === 'access_checked' && (
                <div className="commerce-alert commerce-success" role="status">
                  Public page returned HTTP 200 and the check was saved.
                </div>
              )}
              {publicPageError ? (
                <div className="commerce-alert" role="status">
                  Apply migration 20261210002000_commerce_public_pages_and_pricing.sql to enable
                  public product pages.
                </div>
              ) : (
                <>
                  <details className="commerce-product-editor">
                    <summary>Owner-only product-page preview</summary>
                    <p className="commerce-form-note">
                      This preview uses the saved product record. Republish after editing to update
                      the public snapshot.
                    </p>
                    <PublicProductPage product={previewProduct} />
                  </details>
                  {publicPage?.is_published && publicProductUrl && (
                    <p className="commerce-form-note">
                      Public URL:{' '}
                      <a href={publicProductUrl} rel="noreferrer" target="_blank">
                        {publicProductUrl}
                      </a>
                    </p>
                  )}
                  {publicProductUrlError && (
                    <p className="commerce-form-note">
                      The public site URL configuration is invalid; correct it before sharing this
                      page.
                    </p>
                  )}
                  {publicPage?.is_published && (
                    <div className="commerce-form-note">
                      {publicPage.public_access_checked_at ? (
                        <p>
                          Public accessibility last confirmed{' '}
                          {new Date(publicPage.public_access_checked_at).toLocaleString('en-ZA')}
                          {publicPage.public_access_url ? ` · ${publicPage.public_access_url}` : ''}
                        </p>
                      ) : (
                        <p>
                          Public accessibility has not yet been confirmed from the deployed site.
                        </p>
                      )}
                      <form action="/api/commerce-intelligence/public-pages" method="post">
                        <input name="productId" type="hidden" value={product.id} />
                        <input name="action" type="hidden" value="verify_access" />
                        <button className="commerce-secondary" type="submit">
                          Check public accessibility
                        </button>
                      </form>
                    </div>
                  )}
                  {productPageMissing.length > 0 && (
                    <p className="commerce-form-note">
                      Missing before publication: {productPageMissing.join(', ')}.
                    </p>
                  )}
                  <form
                    action="/api/commerce-intelligence/public-pages"
                    className="commerce-form commerce-form-layout"
                    method="post"
                  >
                    <input name="productId" type="hidden" value={product.id} />
                    <input
                      name="action"
                      type="hidden"
                      value={publicPage?.is_published ? 'unpublish' : 'publish'}
                    />
                    {!publicPage?.is_published && (
                      <>
                        <label>
                          <input name="contentRightsConfirmed" required type="checkbox" />I confirm
                          that Zar Horizon is authorized to publish this product content.
                        </label>
                        <label>
                          <input name="imageRightsConfirmed" required type="checkbox" />I confirm
                          that the product image is authorized for public use.
                        </label>
                      </>
                    )}
                    <button
                      className="commerce-primary"
                      disabled={
                        Boolean(publicPageError) ||
                        (!publicPage?.is_published && productPageMissing.length > 0)
                      }
                      type="submit"
                    >
                      {publicPage?.is_published
                        ? 'Unpublish product page'
                        : 'Publish public product page'}
                    </button>
                  </form>
                </>
              )}
            </section>
            <section className="commerce-panel commerce-public-workflows">
              <div className="commerce-panel-heading">
                <div>
                  <p>AMAZON SELLER CENTRAL</p>
                  <h2>URL-based listing preparation</h2>
                </div>
              </div>
              <p className="commerce-form-note">
                This workflow prepares a public URL for Seller Central and records owner-entered
                submission outcomes. It does not connect to Amazon SP-API or submit listings
                automatically.
              </p>
              <ProductSalesTools
                productName={product.name}
                title={listingPackage?.title || ''}
                description={listingPackage?.description || product.description || ''}
                category={listingPackage?.category || product.category || ''}
                keywords={listingPackage?.keywords || []}
                specifications={listingPackage?.specifications || ''}
                sellingPoints={listingPackage?.keySellingPoints || []}
                publicUrl={publicProductUrl || ''}
              />
              {amazonSubmissionError || listingApprovalError ? (
                <div className="commerce-alert" role="status">
                  Apply migration 20261210002000_commerce_public_pages_and_pricing.sql to enable
                  listing tracking.
                </div>
              ) : publicPage?.is_published ? (
                <>
                  {publicProductUrl && (
                    <p className="commerce-form-note">
                      Seller Central source URL:{' '}
                      <a href={publicProductUrl} rel="noreferrer" target="_blank">
                        {publicProductUrl}
                      </a>
                    </p>
                  )}
                  {!hasCurrentListingApproval ? (
                    <>
                      <p>
                        Listing preparation requires an approved owner approval request
                        (publish_listing).
                        {listingApproval?.status === 'pending' && <> Current request: pending. </>}
                      </p>
                      <Link className="commerce-secondary" href="/commerce-intelligence/approvals">
                        Review approval queue
                      </Link>
                      {listingApproval?.status !== 'pending' && (
                        <form action="/api/commerce-intelligence/amazon-listings" method="post">
                          <input name="productId" type="hidden" value={product.id} />
                          <input name="action" type="hidden" value="request_approval" />
                          <button className="commerce-primary" type="submit">
                            Request listing-preparation approval
                          </button>
                        </form>
                      )}
                    </>
                  ) : !hasCurrentPublicAccess ? (
                    <p className="commerce-form-note">
                      Run a fresh public-access check above before preparing the Seller Central URL.
                    </p>
                  ) : !amazonSubmission || amazonSubmission.status === 'rejected' ? (
                    <form action="/api/commerce-intelligence/amazon-listings" method="post">
                      <input name="productId" type="hidden" value={product.id} />
                      <input name="action" type="hidden" value="prepared" />
                      <button className="commerce-primary" type="submit">
                        Prepare approved product for Seller Central
                      </button>
                    </form>
                  ) : (
                    <div className="commerce-form-note">
                      Current listing status: <strong>{amazonSubmission.status}</strong>
                      {amazonSubmission.seller_central_reference && (
                        <span> · Reference: {amazonSubmission.seller_central_reference}</span>
                      )}
                    </div>
                  )}
                  {amazonSubmission?.status === 'prepared' && (
                    <form
                      action="/api/commerce-intelligence/amazon-listings"
                      className="commerce-form commerce-form-layout"
                      method="post"
                    >
                      <input name="productId" type="hidden" value={product.id} />
                      <input name="action" type="hidden" value="submitted" />
                      <label>
                        Seller Central reference (optional)
                        <input maxLength={240} name="reference" />
                      </label>
                      <label>
                        Submission note
                        <input maxLength={1000} name="note" />
                      </label>
                      <button className="commerce-primary" type="submit">
                        Record Seller Central submission
                      </button>
                    </form>
                  )}
                  {amazonSubmission?.status === 'submitted' && (
                    <div className="commerce-form commerce-form-layout">
                      {(['approved', 'rejected'] as const).map((decision) => (
                        <form
                          action="/api/commerce-intelligence/amazon-listings"
                          key={decision}
                          method="post"
                        >
                          <input name="productId" type="hidden" value={product.id} />
                          <input name="action" type="hidden" value={decision} />
                          <label>
                            {decision === 'approved' ? 'Approval note' : 'Rejection reason'}
                            <input maxLength={1000} name="note" required />
                          </label>
                          <button className="commerce-secondary" type="submit">
                            Record {decision}
                          </button>
                        </form>
                      ))}
                    </div>
                  )}
                  {amazonEventsError ? (
                    <p className="commerce-form-note">
                      Listing execution history could not be loaded.
                    </p>
                  ) : amazonEvents.length > 0 ? (
                    <div className="commerce-evidence">
                      {amazonEvents.map((event) => (
                        <article key={event.id}>
                          <strong>{event.new_status}</strong>
                          <small>
                            {new Date(event.created_at).toLocaleString('en-ZA')}
                            {event.seller_central_reference
                              ? ` · ${event.seller_central_reference}`
                              : ''}
                          </small>
                          <p>{event.note}</p>
                        </article>
                      ))}
                    </div>
                  ) : null}
                </>
              ) : (
                <p>
                  Publish the authorized product page before preparing a Seller Central listing.
                </p>
              )}
            </section>
            <section className="commerce-panel commerce-public-workflows">
              <div className="commerce-panel-heading">
                <div>
                  <p>RETAILER PRICE INTELLIGENCE</p>
                  <h2>Source-linked price history</h2>
                </div>
              </div>
              {query.retail === 'recorded' && (
                <div className="commerce-alert commerce-success" role="status">
                  Retailer price recorded as unverified. Review the source and product match before
                  comparison.
                </div>
              )}
              {query.retail === 'reviewed' && (
                <div className="commerce-alert commerce-success" role="status">
                  Retailer price review saved to the verification history.
                </div>
              )}
              {retailerPricesError ? (
                <div className="commerce-alert" role="status">
                  Apply migration 20261210002000_commerce_public_pages_and_pricing.sql to record
                  retailer prices.
                </div>
              ) : (
                <>
                  <form
                    action="/api/commerce-intelligence/retail-price-observations"
                    className="commerce-form commerce-form-layout"
                    method="post"
                  >
                    <input name="productId" type="hidden" value={product.id} />
                    <label>
                      Retailer
                      <input maxLength={240} name="retailerName" required />
                    </label>
                    <label>
                      Public source URL
                      <input maxLength={2000} name="sourceUrl" required type="url" />
                    </label>
                    <label>
                      Observed price
                      <input min="0.01" name="price" required step="0.01" type="number" />
                    </label>
                    <label>
                      Currency
                      <input defaultValue="ZAR" maxLength={3} name="currency" required />
                    </label>
                    <label>
                      Availability shown
                      <input maxLength={240} name="availability" />
                    </label>
                    <p className="commerce-form-note">
                      Prices are saved as unverified at entry. Verification requires an owner review
                      of the public page and exact product match.
                    </p>
                    <button className="commerce-primary" type="submit">
                      Record retailer observation
                    </button>
                  </form>
                  {comparableRetailPrices.length > 0 && (
                    <section className="commerce-comparison">
                      <h3>Comparable verified observations · last 30 days</h3>
                      {[...new Set(comparableRetailPrices.map((item) => item.currency))].map(
                        (currency) => {
                          const prices = comparableRetailPrices
                            .filter((item) => item.currency === currency)
                            .sort((left, right) => Number(left.price) - Number(right.price));
                          return (
                            <p key={currency}>
                              {currency} {Number(prices[0].price).toFixed(2)} lowest observed ·{' '}
                              {prices.length} verified retailer{prices.length === 1 ? '' : 's'} · no
                              currency conversion applied
                            </p>
                          );
                        },
                      )}
                    </section>
                  )}
                  <div className="commerce-evidence">
                    {(retailerPrices ?? []).map((observation) => (
                      <article key={observation.id}>
                        <div>
                          <strong>
                            {observation.retailer_name} · {observation.currency}{' '}
                            {Number(observation.price).toFixed(2)}
                          </strong>
                          <small>
                            {observation.verification_status} ·{' '}
                            {new Date(observation.observed_at).toLocaleString('en-ZA')}
                            {observation.availability ? ` · ${observation.availability}` : ''}
                          </small>
                        </div>
                        <a href={observation.source_url} rel="noreferrer" target="_blank">
                          Source ↗
                        </a>
                        <details className="supplier-record-editor">
                          <summary>Review observation</summary>
                          <form
                            action="/api/commerce-intelligence/retail-price-observations"
                            className="commerce-inline-review"
                            method="post"
                          >
                            <input name="action" type="hidden" value="review" />
                            <input name="productId" type="hidden" value={product.id} />
                            <input name="observationId" type="hidden" value={observation.id} />
                            <label>
                              <input
                                defaultChecked={observation.product_match_confirmed}
                                name="productMatchConfirmed"
                                type="checkbox"
                              />
                              I confirmed this source page matches the exact product and variation.
                            </label>
                            <select
                              defaultValue={observation.verification_status}
                              name="status"
                              aria-label="Retail price review status"
                            >
                              <option value="verified">Mark verified</option>
                              <option value="review_required">Needs further review</option>
                              <option value="unverified">Keep unverified</option>
                            </select>
                            <label>
                              Review note
                              <input maxLength={1000} name="note" required />
                            </label>
                            <button className="commerce-secondary" type="submit">
                              Save price review
                            </button>
                          </form>
                        </details>
                      </article>
                    ))}
                  </div>
                </>
              )}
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
              {financeInputs && expectedScenario && (
                <div className="commerce-profit-grid">
                  <article>
                    <span>Supplier cost · {latestScenario?.quote_verification_status}</span>
                    <strong>
                      R{' '}
                      {(financeInputs.supplierCost * financeInputs.exchangeRateZarPerUnit).toFixed(
                        2,
                      )}
                    </strong>
                    <small>
                      {financeInputs.supplierCurrency} · exchange rate{' '}
                      {financeInputs.exchangeRateZarPerUnit}
                    </small>
                  </article>
                  <article>
                    <span>International shipping</span>
                    <strong>R {financeInputs.internationalShipping.toFixed(2)}</strong>
                  </article>
                  <article>
                    <span>Insurance</span>
                    <strong>R {financeInputs.insurance.toFixed(2)}</strong>
                  </article>
                  <article>
                    <span>Customs duty</span>
                    <strong>R {expectedScenario.economics.customsDutyZar.toFixed(2)}</strong>
                    <small>{(financeInputs.customsDutyRate * 100).toFixed(2)}% rate</small>
                  </article>
                  <article>
                    <span>Import VAT</span>
                    <strong>R {expectedScenario.economics.importVatZar.toFixed(2)}</strong>
                    <small>{(financeInputs.vatRate * 100).toFixed(2)}% rate</small>
                  </article>
                  <article>
                    <span>Clearing + local transport</span>
                    <strong>
                      R {(financeInputs.clearing + financeInputs.localTransport).toFixed(2)}
                    </strong>
                  </article>
                  <article>
                    <span>Packaging + fulfilment</span>
                    <strong>
                      R {(financeInputs.packaging + financeInputs.fulfilment).toFixed(2)}
                    </strong>
                  </article>
                  <article>
                    <span>Platform, advertising and returns</span>
                    <strong>
                      R{' '}
                      {(
                        expectedScenario.economics.marketplaceFeesZar +
                        expectedScenario.economics.advertisingZar +
                        expectedScenario.economics.returnsAllowanceZar
                      ).toFixed(2)}
                    </strong>
                  </article>
                  <article>
                    <span>Other variable cost</span>
                    <strong>R {financeInputs.otherVariableCost.toFixed(2)}</strong>
                  </article>
                  <article>
                    <span>Expected landed cost</span>
                    <strong>R {expectedScenario.economics.landedCostZar.toFixed(2)}</strong>
                  </article>
                  <article>
                    <span>Gross profit</span>
                    <strong>R {expectedScenario.economics.grossProfitZar.toFixed(2)}</strong>
                  </article>
                  <article>
                    <span>Contribution profit</span>
                    <strong>R {expectedScenario.economics.contributionProfitZar.toFixed(2)}</strong>
                  </article>
                  <article>
                    <span>Suggested selling price</span>
                    <strong>
                      {expectedScenario.economics.suggestedSellingPriceZar === null
                        ? 'Unavailable'
                        : `R ${expectedScenario.economics.suggestedSellingPriceZar.toFixed(2)}`}
                    </strong>
                  </article>
                </div>
              )}
              {financeAssumptions.length > 0 && (
                <div className="commerce-form-note">
                  <strong>Financial evidence and assumptions</strong>
                  {financeAssumptions.map((item) => (
                    <p key={item}>{item}</p>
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
                    <input min="1" name="shippingAllocationUnits" step="1" type="number" />
                  </label>
                  <label>
                    International shipping per unit (ZAR, if not using quote freight)
                    <input min="0" name="internationalShippingZar" step="0.01" type="number" />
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
                    supplied assumption; scenario adjustments are labelled planning assumptions. Use
                    zero only where a cost or fee does not apply.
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
                  Latest supplier-price status: {latestScenario.quote_verification_status}.
                  Financial scenario saved{' '}
                  {new Date(latestScenario.calculated_at).toLocaleString('en-ZA')}.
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
                      {item.source_url && (
                        <a href={item.source_url} rel="noreferrer" target="_blank">
                          Research source ↗
                        </a>
                      )}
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
              <p>DECISION STATUS</p>
              <strong className="commerce-score">{decisionLabel}</strong>
              {assessments?.[0] ? (
                <small>
                  {assessments[0].confidence}% confidence ·{' '}
                  {assessments[0].recommendation.replaceAll('_', ' ')}
                </small>
              ) : (
                <small>Opportunity assessment pending</small>
              )}
              {outstandingInformation.length > 0 ? (
                <div className="commerce-form-note">
                  <strong>Outstanding information</strong>
                  <ul>
                    {outstandingInformation.map((item) => (
                      <li key={item}>{item}</li>
                    ))}
                  </ul>
                </div>
              ) : (
                <p className="commerce-form-note">
                  Required product, evidence, supplier, financial, listing and approval fields are
                  present.
                </p>
              )}
              {generalApprovalError ? (
                <p className="commerce-form-note">
                  General product approval state could not be loaded.
                </p>
              ) : generalApproval ? (
                <p className="commerce-form-note">
                  General approval status: <strong>{generalApproval.status}</strong>
                  {generalApproval.decision_notes ? ` · ${generalApproval.decision_notes}` : ''}
                </p>
              ) : (
                <form action="/api/commerce-intelligence/approvals" method="post">
                  <input name="action" type="hidden" value="request_product_approval" />
                  <input name="productId" type="hidden" value={product.id} />
                  <button
                    className="commerce-primary"
                    disabled={outstandingInformation.length > 0}
                    type="submit"
                  >
                    Request product approval
                  </button>
                </form>
              )}
            </section>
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
                  <h2>Quote history and comparison</h2>
                </div>
              </div>
              {comparisonOffersByCurrency.size > 0 ? (
                <div className="commerce-comparison">
                  <h3>Current owner-qualified suppliers</h3>
                  {[...comparisonOffersByCurrency.entries()].map(([currency, currencyOffers]) => {
                    const ranked = [...(currencyOffers ?? [])].sort(
                      (left, right) => Number(left.unit_price) - Number(right.unit_price),
                    );
                    return (
                      <div key={currency}>
                        <strong>{currency} unit-price comparison</strong>
                        {ranked.map((offer) => {
                          const supplier = Array.isArray(offer.commerce_suppliers)
                            ? offer.commerce_suppliers[0]
                            : offer.commerce_suppliers;
                          return (
                            <p key={offer.id}>
                              {supplier?.name || 'Supplier'} · {currency}{' '}
                              {Number(offer.unit_price).toFixed(2)} · valid through{' '}
                              {new Date(offer.quote_valid_until).toLocaleDateString('en-ZA')}
                              {offer.shipping_cost == null
                                ? ' · freight not recorded'
                                : ` · freight separately ${currency} ${Number(offer.shipping_cost).toFixed(2)}`}
                            </p>
                          );
                        })}
                      </div>
                    );
                  })}
                  <small>
                    Unit prices are compared only within the same currency; freight is not converted
                    or allocated.
                  </small>
                </div>
              ) : (
                <p className="commerce-form-note">
                  No current verified quotes from owner-qualified suppliers are comparable. Quotes
                  without a validity date remain in history but are not treated as current.
                </p>
              )}
              {offers?.length ? (
                offers.map((offer) => {
                  const supplier = Array.isArray(offer.commerce_suppliers)
                    ? offer.commerce_suppliers[0]
                    : offer.commerce_suppliers;
                  return (
                    <div className="commerce-offer" key={offer.id}>
                      <strong>
                        {supplier?.name || 'Supplier'} · {offer.currency}{' '}
                        {Number(offer.unit_price).toFixed(2)}
                      </strong>
                      <small>
                        Quote {offer.verification_status} · Supplier{' '}
                        {supplier?.reliability_status || 'unqualified'} ·{' '}
                        {offer.lead_time_days == null
                          ? 'Availability / lead time pending'
                          : `Availability / lead time ${offer.lead_time_days} days`}
                      </small>
                      <p>
                        Location: {supplier?.country || 'Not recorded'}
                        {supplier?.website && (
                          <>
                            {' '}
                            ·{' '}
                            <a href={supplier.website} rel="noreferrer" target="_blank">
                              Supplier website ↗
                            </a>
                          </>
                        )}
                        {supplier?.contact && <> · Contact: {supplier.contact}</>}
                      </p>
                      <p>
                        MOQ:{' '}
                        {offer.minimum_order_quantity == null
                          ? 'Not recorded'
                          : offer.minimum_order_quantity}
                        {offer.quote_valid_until &&
                          ` · Quote valid through ${new Date(offer.quote_valid_until).toLocaleDateString('en-ZA')}`}
                        {offer.payment_terms && ` · ${offer.payment_terms}`}
                      </p>
                      {offer.source_url ? (
                        <p>
                          <a href={offer.source_url} rel="noreferrer" target="_blank">
                            Product source / quotation ↗
                          </a>
                        </p>
                      ) : (
                        <p>Quotation source URL missing.</p>
                      )}
                      {offer.notes && <p>{offer.notes}</p>}
                    </div>
                  );
                })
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
