import Link from 'next/link';
import { redirect } from 'next/navigation';
import CommerceProductCard from '@/components/commerce-product-card';
import CommerceSidebar from '@/components/commerce-sidebar';
import CsvProductImport from '@/components/csv-product-import';
import { latestCommerceProfitEstimate } from '@/lib/commerce-products';
import { createServerSupabaseClient } from '@/lib/supabase/server';

type SearchParams = {
  q?: string;
  category?: string;
  status?: string;
  score?: string;
  market?: string;
  favorite_error?: string;
};

function queryHref(params: SearchParams, updates: Partial<SearchParams>) {
  const next = new URLSearchParams();
  for (const [key, value] of Object.entries({ ...params, ...updates })) {
    if (value) next.set(key, value);
  }
  const query = next.toString();
  return query ? `/commerce-intelligence?${query}` : '/commerce-intelligence';
}

export default async function ProductSearchPage({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  const params = await searchParams;
  const supabase = await createServerSupabaseClient();
  if (!supabase) redirect('/commerce-intelligence/login');

  let productQuery = supabase
    .from('commerce_products')
    .select(
      '*, commerce_profit_estimates(supplier_cost_zar, contribution_zar, contribution_margin, calculated_at), commerce_supplier_offers(id, verification_status)',
      { count: 'exact' },
    )
    .order('created_at', { ascending: false })
    .limit(60);

  const search = params.q?.trim().slice(0, 100);
  if (search) productQuery = productQuery.ilike('name', `%${search}%`);
  if (params.category) productQuery = productQuery.eq('category', params.category);
  if (params.status) productQuery = productQuery.eq('lifecycle_status', params.status);
  if (params.market) productQuery = productQuery.ilike('market', `%${params.market}%`);
  if (params.score === 'high') productQuery = productQuery.gte('opportunity_score', 70);
  if (params.score === 'scored') productQuery = productQuery.not('opportunity_score', 'is', null);

  const [
    { data: products, error: productError, count: resultCount },
    { data: categoryRows, error: categoryError },
    { count: totalCount, error: totalError },
    { count: viableCount, error: viableError },
    { count: supplierCount, error: supplierError },
    { error: favoriteColumnError },
    { data: userResult },
  ] = await Promise.all([
    productQuery,
    supabase.from('commerce_products').select('category').not('category', 'is', null).limit(1000),
    supabase.from('commerce_products').select('id', { count: 'exact', head: true }),
    supabase
      .from('commerce_products')
      .select('id', { count: 'exact', head: true })
      .in('lifecycle_status', ['viable', 'awaiting_approval', 'published']),
    supabase
      .from('commerce_suppliers')
      .select('id', { count: 'exact', head: true })
      .eq('reliability_status', 'verified'),
    supabase.from('commerce_products').select('is_favorite').limit(1),
    supabase.auth.getUser(),
  ]);

  const error = productError || categoryError || totalError || viableError || supplierError;
  const categories = [...new Set((categoryRows ?? []).map((row) => row.category).filter(Boolean))]
    .filter((category): category is string => Boolean(category))
    .sort((a, b) => a.localeCompare(b));
  const margins =
    products?.flatMap((product) => {
      const estimate = latestCommerceProfitEstimate(product.commerce_profit_estimates);
      return estimate ? [Number(estimate.contribution_margin) * 100] : [];
    }) ?? [];
  const averageMargin = margins.length
    ? `${(margins.reduce((total, margin) => total + margin, 0) / margins.length).toFixed(1)}%`
    : '—';
  const returnTo = queryHref(params, {});
  const email = userResult.user?.email ?? '';
  const initials = email ? email.slice(0, 1).toUpperCase() : 'ZH';

  return (
    <main className="commerce-shell discovery-shell">
      <CommerceSidebar active="search" />
      <section className="commerce-content discovery-content">
        <header className="discovery-header">
          <div className="discovery-heading">
            <p className="commerce-kicker">PRODUCT INTELLIGENCE · SOUTH AFRICA FIRST</p>
            <h1>
              Find products worth
              <br />
              <em>bringing to market.</em>
            </h1>
            <p className="discovery-subtitle">
              Explore your recorded opportunities, compare evidence, and decide what to research
              next.
            </p>
          </div>
          <div className="discovery-profile">
            <Link
              aria-label="Open approval centre"
              className="notification-link"
              href="/commerce-intelligence/approvals"
              title="Approval centre"
            >
              ♧
            </Link>
            <span className="profile-avatar" title={email || 'Zar Horizon user'}>
              {initials}
            </span>
          </div>
        </header>

        <form action="/commerce-intelligence" className="discovery-search" method="get">
          <span aria-hidden="true">⌕</span>
          <label className="sr-only" htmlFor="product-search">
            Search recorded products
          </label>
          <input
            defaultValue={params.q}
            id="product-search"
            maxLength={100}
            name="q"
            placeholder="Search products in your catalogue..."
            type="search"
          />
          {params.category && <input name="category" type="hidden" value={params.category} />}
          {params.status && <input name="status" type="hidden" value={params.status} />}
          {params.score && <input name="score" type="hidden" value={params.score} />}
          {params.market && <input name="market" type="hidden" value={params.market} />}
          <button aria-label="Search products" type="submit">
            Search <span aria-hidden="true">⌕</span>
          </button>
        </form>

        {error ? (
          <div className="commerce-alert" role="alert">
            Product data could not be loaded from Supabase. Check table access and RLS policies,
            then reload.
          </div>
        ) : (
          <>
            <div className="discovery-filter-row">
              <nav aria-label="Filter by product category" className="category-chips">
                <Link
                  aria-current={!params.category ? 'page' : undefined}
                  className={`category-chip${!params.category ? ' selected' : ''}`}
                  href={queryHref(params, { category: undefined })}
                >
                  ◇ All Categories
                </Link>
                {categories.map((category) => (
                  <Link
                    aria-current={params.category === category ? 'page' : undefined}
                    className={`category-chip${params.category === category ? ' selected' : ''}`}
                    href={queryHref(params, { category })}
                    key={category}
                  >
                    {category}
                  </Link>
                ))}
              </nav>
              <details className="filter-details">
                <summary>
                  More filters <span aria-hidden="true">⌄</span>
                </summary>
                <form action="/commerce-intelligence" className="filter-popover" method="get">
                  {params.q && <input name="q" type="hidden" value={params.q} />}
                  {params.category && (
                    <input name="category" type="hidden" value={params.category} />
                  )}
                  <label>
                    Lifecycle status
                    <select defaultValue={params.status ?? ''} name="status">
                      <option value="">All statuses</option>
                      {[
                        'discovered',
                        'research_pending',
                        'research_completed',
                        'opportunity_scored',
                        'viable',
                        'watchlist',
                        'awaiting_approval',
                        'not_viable',
                      ].map((status) => (
                        <option key={status} value={status}>
                          {status.replaceAll('_', ' ')}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label>
                    Score
                    <select defaultValue={params.score ?? ''} name="score">
                      <option value="">Any score</option>
                      <option value="scored">Scored only</option>
                      <option value="high">70 or higher</option>
                    </select>
                  </label>
                  <label>
                    Market
                    <input defaultValue={params.market ?? ''} maxLength={60} name="market" />
                  </label>
                  <button className="commerce-primary" type="submit">
                    Apply filters
                  </button>
                </form>
              </details>
            </div>

            {params.favorite_error && (
              <div className="commerce-alert" role="alert">
                A favorite could not be saved. Apply the Commerce Intelligence discovery UI
                migration and try again.
              </div>
            )}

            <div className="discovery-results-heading">
              <div>
                <h2>
                  {params.status === 'watchlist' ? 'Your watchlist' : 'Your product research'}
                </h2>
                <p>
                  {resultCount ?? 0} matching record{resultCount === 1 ? '' : 's'} · Data from
                  Supabase
                </p>
              </div>
              <details className="commerce-create">
                <summary>＋ Import CSV</summary>
                <CsvProductImport />
              </details>
              <details className="commerce-create">
                <summary>＋ Add product</summary>
                <form
                  action="/api/commerce-intelligence/products"
                  className="commerce-form"
                  method="post"
                >
                  <label>
                    Product name
                    <input maxLength={240} name="name" required />
                  </label>
                  <label>
                    Category
                    <input maxLength={120} name="category" />
                  </label>
                  <label>
                    Market
                    <input defaultValue="South Africa" maxLength={80} name="market" required />
                  </label>
                  <label>
                    Source URL
                    <input maxLength={2000} name="source_url" type="url" />
                  </label>
                  <label>
                    Public product URL
                    <input maxLength={2000} name="product_url" type="url" />
                  </label>
                  <label>
                    Target audience
                    <input maxLength={500} name="target_audience" />
                  </label>
                  <label>
                    Acquisition cost
                    <input min="0" name="acquisition_cost" step="0.01" type="number" />
                  </label>
                  <label>
                    Acquisition currency
                    <input defaultValue="ZAR" maxLength={3} name="acquisition_currency" required />
                  </label>
                  <label>
                    Intended selling price (ZAR)
                    <input min="0" name="selling_price_zar" step="0.01" type="number" />
                  </label>
                  <label>
                    Current stock
                    <input min="0" name="stock_quantity" step="1" type="number" />
                  </label>
                  <label>
                    Product image URL (rights unverified by default)
                    <input maxLength={2000} name="image_url" type="url" />
                  </label>
                  <label>
                    Description
                    <textarea maxLength={4000} name="description" />
                  </label>
                  <label>
                    Specifications (JSON object)
                    <textarea name="specifications" placeholder='{"material":"Cotton"}' />
                  </label>
                  <label>
                    Variants (JSON array)
                    <textarea name="variants" placeholder='[{"size":"M","colour":"Navy"}]' />
                  </label>
                  <label>
                    Notes
                    <textarea maxLength={4000} name="notes" />
                  </label>
                  <button className="commerce-primary" type="submit">
                    Save product record
                  </button>
                </form>
              </details>
            </div>

            {products?.length ? (
              <div className="commerce-product-grid discovery-product-grid">
                {products.map((product) => (
                  <CommerceProductCard
                    favoriteAvailable={!favoriteColumnError}
                    key={product.id}
                    product={product}
                    returnTo={returnTo}
                  />
                ))}
              </div>
            ) : (
              <div className="discovery-empty">
                <div aria-hidden="true" className="empty-product-mark">
                  ◇
                </div>
                <div>
                  <h3>
                    {search ? 'No matching product records' : 'Your product workspace is ready'}
                  </h3>
                  <p>
                    {search
                      ? 'Try another search or clear some filters. No sample products are shown here.'
                      : 'Products will appear after you add real records or connect a research provider. No demo data is used.'}
                  </p>
                  <Link
                    className="commerce-primary"
                    href={queryHref(params, {
                      q: undefined,
                      category: undefined,
                      status: undefined,
                      score: undefined,
                      market: undefined,
                    })}
                  >
                    {search || params.category || params.status
                      ? 'Clear filters'
                      : 'Explore your catalogue'}
                  </Link>
                </div>
              </div>
            )}

            <footer className="discovery-summary" aria-label="Live catalogue summary">
              <div>
                <span>Catalogue records</span>
                <strong>{totalCount ?? 0}</strong>
              </div>
              <div>
                <span>Verified opportunities</span>
                <strong>{viableCount ?? 0}</strong>
              </div>
              <div>
                <span>Avg. margin in shown results</span>
                <strong>{averageMargin}</strong>
              </div>
              <div>
                <span>Verified suppliers</span>
                <strong>{supplierCount ?? 0}</strong>
              </div>
              <div className="discovery-summary-note">
                Values reflect saved records only. “—” means no estimate is available.
              </div>
            </footer>
          </>
        )}
      </section>
    </main>
  );
}
