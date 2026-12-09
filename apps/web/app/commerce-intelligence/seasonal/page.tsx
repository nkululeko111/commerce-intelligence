import CommerceSidebar from '@/components/commerce-sidebar';
import { createServerSupabaseClient } from '@/lib/supabase/server';

export default async function SeasonalPage() {
  const supabase = await createServerSupabaseClient();
  if (!supabase) return <main className="commerce-standalone">Supabase is not configured.</main>;
  const { data: events, error } = await supabase
    .from('commerce_seasonal_events')
    .select('*')
    .order('event_start')
    .limit(100);
  return (
    <main className="commerce-shell discovery-shell">
      <CommerceSidebar active="" />
      <section className="commerce-content discovery-content">
        <header className="commerce-header">
          <div>
            <p>18-MONTH OUTLOOK</p>
            <h1>Seasonal planner</h1>
          </div>
        </header>
        {error ? (
          <div className="commerce-alert" role="alert">
            Seasonal events could not be loaded from Supabase.
          </div>
        ) : events?.length ? (
          <div className="commerce-seasonal-list">
            {events.map((event) => (
              <article key={event.id}>
                <time>
                  {new Date(`${event.event_start}T00:00:00`).toLocaleDateString('en-ZA', {
                    day: '2-digit',
                    month: 'short',
                    year: 'numeric',
                  })}
                </time>
                <div>
                  <span className={`commerce-status priority-${event.priority}`}>
                    {event.priority.replace('_', ' ')}
                  </span>
                  <h2>{event.name}</h2>
                  <p>{event.geography}</p>
                  <dl>
                    <div>
                      <dt>Research</dt>
                      <dd>{event.research_start || 'Not set'}</dd>
                    </div>
                    <div>
                      <dt>Sourcing</dt>
                      <dd>{event.sourcing_start || 'Not set'}</dd>
                    </div>
                    <div>
                      <dt>Sell</dt>
                      <dd>{event.selling_start || 'Not set'}</dd>
                    </div>
                  </dl>
                </div>
              </article>
            ))}
          </div>
        ) : (
          <div className="commerce-empty">
            <strong>No seasonal events recorded</strong>
            <p>Add real calendar events and preparation windows to the Supabase seasonal table.</p>
          </div>
        )}
      </section>
    </main>
  );
}
