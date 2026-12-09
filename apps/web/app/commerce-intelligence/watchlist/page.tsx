import CommerceProductCard from '@/components/commerce-product-card';
import CommerceSidebar from '@/components/commerce-sidebar';
import { createServerSupabaseClient } from '@/lib/supabase/server';

export default async function WatchlistPage() {
  const supabase = await createServerSupabaseClient();
  if (!supabase) {
    return <main className="commerce-standalone">Supabase configuration is required.</main>;
  }
  const { data: products, error } = await supabase
    .from('commerce_products')
    .select(
      '*, commerce_profit_estimates(supplier_cost_zar, contribution_zar, contribution_margin, calculated_at), commerce_supplier_offers(id, verification_status)',
    )
    .eq('lifecycle_status', 'watchlist')
    .order('updated_at', { ascending: false });

  return (
    <main className="commerce-shell discovery-shell">
      <CommerceSidebar active="watchlist" />
      <section className="commerce-content discovery-content">
        <header className="discovery-header">
          <div>
            <p className="commerce-kicker">MONITORING</p>
            <h1>Watchlist</h1>
            <p className="discovery-subtitle">
              Products you have explicitly marked for continued review.
            </p>
          </div>
        </header>
        {error ? (
          <div className="commerce-alert" role="alert">
            Watchlist records could not be loaded from Supabase.
          </div>
        ) : products?.length ? (
          <div className="commerce-product-grid discovery-product-grid">
            {products.map((product) => (
              <CommerceProductCard
                key={product.id}
                product={product}
                returnTo="/commerce-intelligence/watchlist"
              />
            ))}
          </div>
        ) : (
          <div className="discovery-empty">
            <div aria-hidden="true" className="empty-product-mark">
              ◷
            </div>
            <div>
              <h3>No watchlist records yet</h3>
              <p>
                Set a product lifecycle to “watchlist” to monitor it here. No sample records are
                included.
              </p>
            </div>
          </div>
        )}
      </section>
    </main>
  );
}
