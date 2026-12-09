import CommerceSidebar from '@/components/commerce-sidebar';
import { createServerSupabaseClient } from '@/lib/supabase/server';

export default async function SuppliersPage() {
  const supabase = await createServerSupabaseClient();
  if (!supabase) return <main className="commerce-standalone">Supabase is not configured.</main>;
  const { data: suppliers, error } = await supabase
    .from('commerce_suppliers')
    .select('*')
    .order('created_at', { ascending: false });
  return (
    <main className="commerce-shell discovery-shell">
      <CommerceSidebar active="suppliers" />
      <section className="commerce-content discovery-content">
        <header className="commerce-header">
          <div>
            <p>SOURCING DIRECTORY</p>
            <h1>Suppliers</h1>
          </div>
        </header>
        {error ? (
          <div className="commerce-alert" role="alert">
            Supplier records could not be loaded from Supabase.
          </div>
        ) : suppliers?.length ? (
          <div className="commerce-supplier-grid">
            {suppliers.map((supplier) => (
              <article key={supplier.id}>
                <h2>{supplier.name}</h2>
                <p>{supplier.country || 'Country not recorded'}</p>
                {supplier.website && (
                  <a href={supplier.website} target="_blank" rel="noreferrer">
                    Website ↗
                  </a>
                )}
                <span className="commerce-status">{supplier.reliability_status}</span>
              </article>
            ))}
          </div>
        ) : (
          <div className="commerce-empty">
            <strong>No suppliers recorded</strong>
            <p>
              Add verified suppliers and offers through Supabase or the planned commercial
              operations workflow.
            </p>
          </div>
        )}
      </section>
    </main>
  );
}
