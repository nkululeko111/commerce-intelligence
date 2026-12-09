import CommerceSidebar from '@/components/commerce-sidebar';
import { createServerSupabaseClient } from '@/lib/supabase/server';

export default async function ApprovalsPage() {
  const supabase = await createServerSupabaseClient();
  if (!supabase) return <main className="commerce-standalone">Supabase is not configured.</main>;
  const { data: requests, error } = await supabase
    .from('commerce_approval_requests')
    .select('*')
    .order('created_at', { ascending: false });
  return (
    <main className="commerce-shell discovery-shell">
      <CommerceSidebar active="" />
      <section className="commerce-content discovery-content">
        <header className="commerce-header">
          <div>
            <p>HUMAN CONTROL</p>
            <h1>Approval centre</h1>
          </div>
        </header>
        {error ? (
          <div className="commerce-alert" role="alert">
            Approval requests could not be loaded from Supabase.
          </div>
        ) : requests?.length ? (
          <div className="commerce-approval-table">
            {requests.map((request) => (
              <article key={request.id}>
                <div>
                  <span className={`commerce-status ${request.status}`}>{request.status}</span>
                  <h2>{request.title}</h2>
                  <p>{request.summary || 'No summary recorded.'}</p>
                  <small>{request.action_type.replaceAll('_', ' ')}</small>
                </div>
                {request.status === 'pending' && (
                  <form
                    action="/api/commerce-intelligence/approvals"
                    method="post"
                    className="commerce-decision"
                  >
                    <input type="hidden" name="id" value={request.id} />
                    <textarea name="notes" placeholder="Decision notes"></textarea>
                    <button
                      className="commerce-secondary"
                      name="decision"
                      value="rejected"
                      type="submit"
                    >
                      Reject
                    </button>
                    <button
                      className="commerce-primary"
                      name="decision"
                      value="approved"
                      type="submit"
                    >
                      Approve
                    </button>
                  </form>
                )}
              </article>
            ))}
          </div>
        ) : (
          <div className="commerce-empty">
            <strong>No approval requests recorded</strong>
            <p>Commercial actions remain blocked until a real approval request is created.</p>
          </div>
        )}
      </section>
    </main>
  );
}
