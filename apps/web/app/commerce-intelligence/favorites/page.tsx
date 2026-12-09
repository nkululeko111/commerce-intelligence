import CommerceProductCard from '@/components/commerce-product-card';
import CommerceSidebar from '@/components/commerce-sidebar';
import { createServerSupabaseClient } from '@/lib/supabase/server';

export default async function FavoritesPage() {
  const supabase = await createServerSupabaseClient();
  if (!supabase) {
    return <main className="commerce-standalone">Supabase configuration is required.</main>;
  }
  const { data: products, error } = await supabase
    .from('commerce_products')
    .select(
      '*, commerce_profit_estimates(supplier_cost_zar, contribution_zar, contribution_margin, calculated_at), commerce_supplier_offers(id, verification_status)',
    )
    .eq('is_favorite', true)
    .order('updated_at', { ascending: false });

  return (
    <main className="commerce-shell discovery-shell">
      <CommerceSidebar active="favorites" />
      <section className="commerce-content discovery-content">
        <header className="discovery-header">
          <div>
            <p className="commerce-kicker">PERSONAL SHORTLIST</p>
            <h1>Favorites</h1>
            <p className="discovery-subtitle">Your saved products from the internal catalogue.</p>
          </div>
        </header>
        {error ? (
          <div className="commerce-alert" role="alert">
            Favorites are unavailable. Apply the Commerce Intelligence discovery UI migration and
            reload.
          </div>
        ) : products?.length ? (
          <div className="commerce-product-grid discovery-product-grid">
            {products.map((product) => (
              <CommerceProductCard
                key={product.id}
                product={product}
                returnTo="/commerce-intelligence/favorites"
              />
            ))}
          </div>
        ) : (
          <div className="discovery-empty">
            <div aria-hidden="true" className="empty-product-mark">
              ♡
            </div>
            <div>
              <h3>No favorites saved yet</h3>
              <p>Use the heart on a product card to save it to this list.</p>
            </div>
          </div>
        )}
      </section>
    </main>
  );
}
