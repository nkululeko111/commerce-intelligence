import CommerceSidebar from '@/components/commerce-sidebar';
import { createServerSupabaseClient } from '@/lib/supabase/server';

export default async function ResearchPage() {
  const supabase = await createServerSupabaseClient();
  if (!supabase) return <main className="commerce-standalone">Supabase is not configured.</main>;
  const { data: evidence, error } = await supabase
    .from('commerce_research_evidence')
    .select('*')
    .order('observed_at', { ascending: false })
    .limit(100);
  return (
    <main className="commerce-shell discovery-shell">
      <CommerceSidebar active="insights" />
      <section className="commerce-content discovery-content">
        <header className="commerce-header">
          <div>
            <p>SOURCE LEDGER</p>
            <h1>Research history</h1>
          </div>
        </header>
        {error ? (
          <div className="commerce-alert" role="alert">
            Research evidence could not be loaded from Supabase.
          </div>
        ) : evidence?.length ? (
          <div className="commerce-research-list">
            {evidence.map((item) => (
              <article key={item.id}>
                <div>
                  <strong>{item.source_name}</strong>
                  <small>
                    {item.source_type} · {item.geography || 'Geography pending'}
                  </small>
                </div>
                <p>{item.observation}</p>
                <time>{new Date(item.observed_at).toLocaleString('en-ZA')}</time>
              </article>
            ))}
          </div>
        ) : (
          <div className="commerce-empty">
            <strong>No research observations recorded</strong>
            <p>Evidence entries appear here only after a verified source is captured.</p>
          </div>
        )}
      </section>
    </main>
  );
}
