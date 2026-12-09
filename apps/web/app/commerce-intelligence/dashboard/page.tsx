import Link from 'next/link';
import CommerceProductCard from '@/components/commerce-product-card';
import CommerceSidebar from '@/components/commerce-sidebar';
import { createServerSupabaseClient } from '@/lib/supabase/server';

export default async function CommerceDashboard() {
  const supabase = await createServerSupabaseClient();
  if (!supabase) {
    return <main className="commerce-standalone">Supabase configuration is required.</main>;
  }

  const [
    { count: total, error: totalError },
    { count: pending, error: pendingError },
    { count: viable, error: viableError },
    { count: suppliers, error: suppliersError },
    { count: favorites, error: favoritesError },
    { data: products, error: productsError },
    { data: events, error: eventsError },
    { data: approvals, error: approvalsError },
  ] = await Promise.all([
    supabase.from('commerce_products').select('id', { count: 'exact', head: true }),
    supabase
      .from('commerce_products')
      .select('id', { count: 'exact', head: true })
      .in('lifecycle_status', ['discovered', 'research_pending', 'research_completed']),
    supabase
      .from('commerce_products')
      .select('id', { count: 'exact', head: true })
      .in('lifecycle_status', ['viable', 'awaiting_approval', 'published']),
    supabase
      .from('commerce_suppliers')
      .select('id', { count: 'exact', head: true })
      .eq('reliability_status', 'verified'),
    supabase
      .from('commerce_products')
      .select('id', { count: 'exact', head: true })
      .eq('is_favorite', true),
    supabase
      .from('commerce_products')
      .select(
        '*, commerce_profit_estimates(supplier_cost_zar, contribution_zar, contribution_margin, calculated_at), commerce_supplier_offers(id, verification_status)',
      )
      .order('created_at', { ascending: false })
      .limit(4),
    supabase
      .from('commerce_seasonal_events')
      .select('id,name,event_start,priority')
      .gte(
        'event_start',
        new Date().toLocaleDateString('sv-SE', { timeZone: 'Africa/Johannesburg' }),
      )
      .order('event_start')
      .limit(4),
    supabase
      .from('commerce_approval_requests')
      .select('id,title,action_type,created_at')
      .eq('status', 'pending')
      .order('created_at', { ascending: false })
      .limit(4),
  ]);
  const queryError =
    totalError ||
    pendingError ||
    viableError ||
    suppliersError ||
    productsError ||
    eventsError ||
    approvalsError;

  return (
    <main className="commerce-shell discovery-shell">
      <CommerceSidebar active="dashboard" />
      <section className="commerce-content discovery-content">
        <header className="discovery-header">
          <div>
            <p className="commerce-kicker">LIVE BUSINESS POSITION · JOHANNESBURG · ZAR</p>
            <h1>Dashboard</h1>
            <p className="discovery-subtitle">
              Current records and decisions from your commerce workspace.
            </p>
          </div>
          <Link className="commerce-primary" href="/commerce-intelligence">
            Find products
          </Link>
        </header>
        {queryError ? (
          <div className="commerce-alert" role="alert">
            Dashboard data could not be loaded from Supabase. Check table access and RLS policies.
          </div>
        ) : (
          <>
            <section
              aria-label="Live business metrics"
              className="commerce-metrics discovery-metrics"
            >
              <article>
                <span>Products researched</span>
                <strong>{total ?? 0}</strong>
              </article>
              <article>
                <span>Awaiting validation</span>
                <strong>{pending ?? 0}</strong>
              </article>
              <article>
                <span>Viable opportunities</span>
                <strong>{viable ?? 0}</strong>
              </article>
              <article>
                <span>Verified suppliers</span>
                <strong>{suppliers ?? 0}</strong>
              </article>
            </section>

            <div className="dashboard-columns">
              <section className="commerce-panel">
                <div className="commerce-panel-heading">
                  <div>
                    <p>RECENT CATALOGUE ACTIVITY</p>
                    <h2>Latest product records</h2>
                  </div>
                  <Link href="/commerce-intelligence">Browse all</Link>
                </div>
                {products?.length ? (
                  <div className="commerce-product-grid dashboard-product-grid">
                    {products.map((product) => (
                      <CommerceProductCard
                        key={product.id}
                        product={product}
                        returnTo="/commerce-intelligence/dashboard"
                      />
                    ))}
                  </div>
                ) : (
                  <div className="commerce-empty compact">
                    <p>
                      No products recorded yet. Add genuine opportunities to begin tracking
                      performance.
                    </p>
                  </div>
                )}
              </section>
              <aside className="commerce-side-stack">
                <section className="commerce-panel">
                  <div className="commerce-panel-heading">
                    <div>
                      <p>SEASONAL CALENDAR</p>
                      <h2>Upcoming events</h2>
                    </div>
                    <Link href="/commerce-intelligence/seasonal">View</Link>
                  </div>
                  {events?.length ? (
                    events.map((event) => (
                      <div className="dashboard-list-row" key={event.id}>
                        <time>
                          {new Date(`${event.event_start}T00:00:00`).toLocaleDateString('en-ZA', {
                            day: '2-digit',
                            month: 'short',
                          })}
                        </time>
                        <strong>{event.name}</strong>
                        <span>{event.priority.replace('_', ' ')}</span>
                      </div>
                    ))
                  ) : (
                    <div className="commerce-empty compact">
                      <p>No events recorded in the calendar.</p>
                    </div>
                  )}
                </section>
                <section className="commerce-panel">
                  <div className="commerce-panel-heading">
                    <div>
                      <p>HUMAN DECISIONS</p>
                      <h2>Awaiting approval</h2>
                    </div>
                    <Link href="/commerce-intelligence/approvals">Review</Link>
                  </div>
                  {approvals?.length ? (
                    approvals.map((item) => (
                      <Link
                        className="dashboard-approval-row"
                        href="/commerce-intelligence/approvals"
                        key={item.id}
                      >
                        <strong>{item.title}</strong>
                        <small>{item.action_type.replaceAll('_', ' ')}</small>
                      </Link>
                    ))
                  ) : (
                    <div className="commerce-empty compact">
                      <p>No pending approval requests.</p>
                    </div>
                  )}
                </section>
                <section className="dashboard-data-note">
                  Favorites recorded:{' '}
                  {favoritesError
                    ? 'apply the discovery UI migration to enable this count'
                    : (favorites ?? 0)}
                  . Sales, inventory value and actual profit are not shown until transaction records
                  are connected.
                </section>
              </aside>
            </div>
          </>
        )}
      </section>
    </main>
  );
}
