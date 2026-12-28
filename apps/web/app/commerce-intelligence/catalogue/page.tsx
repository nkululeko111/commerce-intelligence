import Image from 'next/image';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { createServerSupabaseClient } from '@/lib/supabase/server';

type SearchParams = {
  category?: string;
  q?: string;
  sort?: string;
};

export default async function ProductCatalogue({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  const params = await searchParams;
  const supabase = await createServerSupabaseClient();
  if (!supabase) redirect('/commerce-intelligence/login');
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect('/commerce-intelligence/login');

  let query = supabase
    .from('commerce_products')
    .select(
      'id,name,description,category,image_url,image_source_name,image_source_url,acquisition_cost,acquisition_currency,selling_price_zar,target_audience,lifecycle_status,updated_at,selling_package,commerce_profit_estimates(contribution_zar,contribution_margin,calculated_at)',
    )
    .eq('owner_id', user.id)
    .limit(200);

  if (params.category) query = query.eq('category', params.category);
  if (params.q?.trim()) query = query.ilike('name', `%${params.q.trim().slice(0, 100)}%`);

  const [{ data: products, error }, { data: categoryRows }] = await Promise.all([
    query,
    supabase
      .from('commerce_products')
      .select('category')
      .eq('owner_id', user.id)
      .not('category', 'is', null)
      .limit(1000),
  ]);
  const categories = [
    ...new Set(
      (categoryRows || [])
        .map((row) => row.category)
        .filter((category): category is string => Boolean(category)),
    ),
  ].sort((a, b) => a.localeCompare(b));
  const standardCategories = [
    'Home & Kitchen',
    'Cleaning',
    'Electronics Accessories',
    'Clothing',
    'Kids & Toys',
    'School & Stationery',
    'Beauty & Personal Care',
    'Sports & Outdoors',
  ];
  const categoryOptions = [
    ...new Set([...standardCategories, ...categories]),
  ].sort((a, b) => a.localeCompare(b));

  const sortedProducts = [...(products || [])].sort((a, b) => {
    const aEstimate = (a.commerce_profit_estimates as Array<{ contribution_zar: number | null }> | null)?.[0]
      ?.contribution_zar;
    const bEstimate = (b.commerce_profit_estimates as Array<{ contribution_zar: number | null }> | null)?.[0]
      ?.contribution_zar;
    const aProfit =
      aEstimate ??
      (a.acquisition_cost != null && a.selling_price_zar != null
        ? Number(a.selling_price_zar) - Number(a.acquisition_cost)
        : null);
    const bProfit =
      bEstimate ??
      (b.acquisition_cost != null && b.selling_price_zar != null
        ? Number(b.selling_price_zar) - Number(b.acquisition_cost)
        : null);
    if (params.sort === 'category') return (a.category || '').localeCompare(b.category || '');
    if (params.sort === 'selling') return Number(b.selling_price_zar || 0) - Number(a.selling_price_zar || 0);
    if (params.sort === 'profit') return Number(bProfit || 0) - Number(aProfit || 0);
    if (params.sort === 'demand') {
      const aDemand = Array.isArray((a.selling_package as { demand?: unknown[] } | null)?.demand)
        ? ((a.selling_package as { demand: unknown[] }).demand.length)
        : 0;
      const bDemand = Array.isArray((b.selling_package as { demand?: unknown[] } | null)?.demand)
        ? ((b.selling_package as { demand: unknown[] }).demand.length)
        : 0;
      return bDemand - aDemand;
    }
    return new Date(b.updated_at).getTime() - new Date(a.updated_at).getTime();
  });

  return (
    <main className="zh-catalogue-shell">
      <header className="zh-catalogue-header">
        <div>
          <p className="commerce-kicker">ZAR HORIZON · PRODUCT TABLE</p>
          <h1>Shopping dashboard</h1>
          <p>Browse saved products, sourcing costs and estimated selling prices.</p>
        </div>
        <Link href="/commerce-intelligence">＋ Ask assistant</Link>
      </header>

      <form className="zh-catalogue-search" action="/commerce-intelligence/catalogue" method="get">
        <input
          defaultValue={params.q}
          name="q"
          placeholder="Search saved products..."
          type="search"
        />
        <select defaultValue={params.category || ''} name="category" aria-label="Filter by category">
          <option value="">All categories</option>
          {categoryOptions.map((category) => (
            <option key={category} value={category}>{category}</option>
          ))}
        </select>
        <select defaultValue={params.sort || 'newest'} name="sort" aria-label="Sort products">
          <option value="newest">Newest</option>
          <option value="category">Category</option>
          <option value="selling">Selling price</option>
          <option value="profit">Estimated profit</option>
          <option value="demand">Demand</option>
        </select>
        <button type="submit">Search</button>
      </form>

      <nav className="zh-category-chips" aria-label="Product categories">
        <Link
          aria-current={!params.category ? 'page' : undefined}
          className={!params.category ? 'active' : ''}
          href="/commerce-intelligence/catalogue"
        >
          All products
        </Link>
        {categories.map((category) => (
          <Link
            aria-current={params.category === category ? 'page' : undefined}
            className={params.category === category ? 'active' : ''}
            href={`/commerce-intelligence/catalogue?category=${encodeURIComponent(category)}`}
            key={category}
          >
            {category}
          </Link>
        ))}
      </nav>

      {error ? (
        <div className="commerce-alert" role="alert">
          Saved products could not be loaded. Check Supabase table access and RLS policies.
        </div>
      ) : (
        <section className="zh-catalogue-grid" aria-label="Saved products">
          {sortedProducts.map((product) => {
            const estimates = product.commerce_profit_estimates as
              | Array<{ contribution_zar: number | null }>
              | null;
            const sourcing = product.acquisition_cost == null ? null : Number(product.acquisition_cost);
            const selling =
              product.selling_price_zar == null ? null : Number(product.selling_price_zar);
            const estimatedProfit =
              estimates?.[0]?.contribution_zar ??
              (sourcing != null &&
              Number.isFinite(sourcing) &&
              selling != null &&
              Number.isFinite(selling)
                ? selling - sourcing
                : null);
            return (
              <article className="zh-catalogue-card" key={product.id}>
                {product.image_url ? (
                  <div className="zh-catalogue-image">
                    <Image
                      alt={product.name}
                      fill
                      unoptimized
                      sizes="(max-width:760px) 100vw, 300px"
                      src={product.image_url}
                    />
                  </div>
                ) : (
                  <div className="zh-catalogue-image zh-catalogue-image-empty">◇</div>
                )}
                <div className="zh-catalogue-body">
                  <p className="zh-category">{product.category || 'Uncategorised'}</p>
                  <h2>{product.name}</h2>
                  <p className="zh-catalogue-description">{product.description}</p>
                  <dl>
                    <div>
                      <dt>Estimated sourcing</dt>
                      <dd>
                        {sourcing != null && Number.isFinite(sourcing)
                          ? `${product.acquisition_currency || 'ZAR'} ${sourcing.toLocaleString('en-ZA')}`
                          : 'Not stated'}
                      </dd>
                    </div>
                    <div>
                      <dt>Estimated sell price</dt>
                      <dd>{selling != null && Number.isFinite(selling) ? `R ${selling.toLocaleString('en-ZA')}` : 'Not established'}</dd>
                    </div>
                    <div>
                      <dt>Estimated profit</dt>
                      <dd>{estimatedProfit == null ? 'Not established' : `R ${Number(estimatedProfit).toLocaleString('en-ZA')}`}</dd>
                    </div>
                  </dl>
                  {product.target_audience && (
                    <p className="zh-catalogue-target">Target: {product.target_audience}</p>
                  )}
                  <Link href={`/commerce-intelligence/products/${product.id}`}>View details</Link>
                </div>
              </article>
            );
          })}
          {!sortedProducts.length && (
            <div className="zh-catalogue-empty">
              <h2>No saved products yet</h2>
              <p>Ask the assistant for recommendations, then save them individually or save all.</p>
              <Link href="/commerce-intelligence">Go to assistant</Link>
            </div>
          )}
        </section>
      )}
    </main>
  );
}
