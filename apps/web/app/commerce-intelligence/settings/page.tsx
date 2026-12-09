import Link from 'next/link';
import CommerceSidebar from '@/components/commerce-sidebar';
import { isMissingSchemaColumn } from '@/lib/commerce-schema';
import { getResearchProviderReadiness } from '@/lib/commerce-intelligence/research';
import { createServerSupabaseClient } from '@/lib/supabase/server';

export default async function CommerceSettingsPage() {
  const supabase = await createServerSupabaseClient();
  if (!supabase) {
    return (
      <main className="commerce-shell discovery-shell">
        <CommerceSidebar active="settings" />
        <section className="commerce-content discovery-content">
          <header className="commerce-header">
            <div>
              <p>SYSTEM CONFIGURATION</p>
              <h1>Settings</h1>
            </div>
          </header>
          <div className="commerce-alert" role="alert">
            Supabase is not configured. Add the Commerce Intelligence project URL and publishable
            key to the server environment.
          </div>
        </section>
      </main>
    );
  }

  const [
    {
      data: { user },
      error: authError,
    },
    { error: databaseError },
    { error: productSchemaError },
    { error: supplierSchemaError },
    { error: offerSchemaError },
  ] = await Promise.all([
    supabase.auth.getUser(),
    supabase.from('commerce_products').select('id', { head: true, count: 'exact' }),
    supabase
      .from('commerce_products')
      .select(
        'target_audience,product_url,specifications,variants,acquisition_cost,acquisition_currency,stock_quantity,notes',
        { head: true },
      )
      .limit(0),
    supabase
      .from('commerce_suppliers')
      .select(
        'contact_person,email,telephone,product_categories,payment_terms,certifications,notes',
        { head: true },
      )
      .limit(0),
    supabase
      .from('commerce_supplier_offers')
      .select('shipping_cost,quote_valid_until,payment_terms,notes', { head: true })
      .limit(0),
  ]);
  const authStatus = authError ? 'Unavailable' : user ? 'Connected' : 'No authenticated session';
  const databaseStatus = databaseError ? 'Unavailable' : 'Connected';
  const schemaErrors = [productSchemaError, supplierSchemaError, offerSchemaError];
  const researchReadiness = getResearchProviderReadiness();
  const catalogueSchemaReady = schemaErrors.every((error) => !error);
  const catalogueMigrationMissing = schemaErrors.some(isMissingSchemaColumn);
  const catalogueSchemaStatus = catalogueSchemaReady
    ? 'Ready'
    : catalogueMigrationMissing
      ? 'Migration required'
      : 'Check unavailable';

  return (
    <main className="commerce-shell discovery-shell">
      <CommerceSidebar active="settings" />
      <section className="commerce-content discovery-content">
        <header className="commerce-header">
          <div>
            <p>SYSTEM CONFIGURATION</p>
            <h1>Settings</h1>
          </div>
        </header>
        <div className="commerce-grid">
          <section className="commerce-panel">
            <div className="commerce-panel-heading">
              <div>
                <p>SUPABASE · LIVE CHECK</p>
                <h2>Connection status</h2>
              </div>
            </div>
            <dl className="commerce-connection-status">
              <div>
                <dt>Authentication service</dt>
                <dd className={authError || !user ? 'status-warning' : 'status-connected'}>
                  {authStatus}
                </dd>
              </div>
              <div>
                <dt>Commerce products table</dt>
                <dd className={databaseError ? 'status-warning' : 'status-connected'}>
                  {databaseStatus}
                </dd>
              </div>
              <div>
                <dt>Manual catalogue fields</dt>
                <dd className={catalogueSchemaReady ? 'status-connected' : 'status-warning'}>
                  {catalogueSchemaStatus}
                </dd>
              </div>
            </dl>
            <p className="commerce-form-note">
              Checks run when the page loads and read no product rows. Apply the catalogue
              foundation migration if required. Row-level security remains responsible for record
              access.
            </p>
          </section>
          <aside className="commerce-panel">
            <p>RESEARCH PROVIDER CONFIGURATION</p>
            <h2>Environment readiness</h2>
            <dl className="commerce-connection-status">
              <div>
                <dt>Groq API key</dt>
                <dd
                  className={
                    researchReadiness.groqConfigured ? 'status-connected' : 'status-warning'
                  }
                >
                  {researchReadiness.groqConfigured ? 'Present' : 'Missing'}
                </dd>
              </div>
              <div>
                <dt>Tavily API key</dt>
                <dd
                  className={
                    researchReadiness.tavilyConfigured ? 'status-connected' : 'status-warning'
                  }
                >
                  {researchReadiness.tavilyConfigured ? 'Present' : 'Missing'}
                </dd>
              </div>
              <div>
                <dt>Optional SearXNG fallback</dt>
                <dd
                  className={
                    researchReadiness.searxngConfigured ? 'status-connected' : 'status-warning'
                  }
                >
                  {researchReadiness.searxngConfigured ? 'Configured' : 'Missing'}
                </dd>
              </div>
              <div>
                <dt>Selected search provider</dt>
                <dd>{researchReadiness.searchProvider}</dd>
              </div>
              <div>
                <dt>Background worker enabled</dt>
                <dd
                  className={
                    researchReadiness.workerConfigured ? 'status-connected' : 'status-warning'
                  }
                >
                  {researchReadiness.workerConfigured ? 'Present' : 'Missing'}
                </dd>
              </div>
            </dl>
            <p className="muted">
              These are configuration checks, not live connectivity checks. The research worker must
              also be running for queued jobs to execute.
            </p>
            <p>WEEKLY RESEARCH SCHEDULE</p>
            <h2>Manage in Commerce research</h2>
            <Link href="/commerce-intelligence/research">Open research controls</Link>
          </aside>
        </div>
      </section>
    </main>
  );
}
