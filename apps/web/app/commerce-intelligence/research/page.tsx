import CommerceSidebar from '@/components/commerce-sidebar';
import { getResearchProviderReadiness } from '@/lib/commerce-intelligence/research';
import { createServerSupabaseClient } from '@/lib/supabase/server';

function isMissingDecisionEngineSchema(error: { code?: string; message?: string } | null) {
  return Boolean(
    error &&
    (['42P01', '42703', 'PGRST202', 'PGRST204', 'PGRST205'].includes(error.code || '') ||
      /commerce_agent_executions.*(does not exist|could not find)|relation .* does not exist/i.test(
        error.message || '',
      )),
  );
}

export default async function ResearchPage({
  searchParams,
}: {
  searchParams: Promise<{ queued?: string; schedule?: string; review?: string }>;
}) {
  const query = await searchParams;
  const supabase = await createServerSupabaseClient();
  if (!supabase) return <main className="commerce-standalone">Supabase is not configured.</main>;
  const [
    { data: evidence, error: evidenceError },
    { data: jobs, error: jobsError },
    { data: schedule, error: scheduleError },
    { data: products },
    { error: reviewSchemaError },
    { data: agentExecutions, error: agentExecutionsError },
    { data: reports, error: reportsError },
  ] = await Promise.all([
    supabase
      .from('commerce_research_evidence')
      .select('*')
      .order('observed_at', { ascending: false })
      .limit(100),
    supabase
      .from('commerce_research_jobs')
      .select(
        'id,research_question,status,attempts,max_attempts,result_summary,error_message,created_at',
      )
      .order('created_at', { ascending: false })
      .limit(15),
    supabase
      .from('commerce_research_schedules')
      .select('enabled,timezone,weekly_day,weekly_time,next_run_at')
      .maybeSingle(),
    supabase.from('commerce_products').select('id,name').order('name').limit(100),
    supabase.from('commerce_verification_reviews').select('id', { head: true }).limit(0),
    supabase
      .from('commerce_agent_executions')
      .select('id,job_id,agent_name,status,provider,model,output,error_message,started_at')
      .order('started_at', { ascending: false })
      .limit(180),
    supabase
      .from('commerce_research_reports')
      .select('id,title,report,delivery_status,delivery_error,delivered_at,created_at')
      .order('created_at', { ascending: false })
      .limit(12),
  ]);
  const readiness = getResearchProviderReadiness();
  const migrationMissing = [jobsError, scheduleError].some(
    (error) =>
      error?.code === '42P01' ||
      error?.code === 'PGRST205' ||
      /relation .*commerce_research_(jobs|schedules).* does not exist/i.test(error?.message || ''),
  );
  const decisionEngineMigrationMissing = isMissingDecisionEngineSchema(agentExecutionsError);
  const schedulerReady =
    !migrationMissing &&
    !decisionEngineMigrationMissing &&
    readiness.workerConfigured &&
    readiness.searchConfigured &&
    readiness.llmConfigured &&
    !readiness.providerConfigurationError;
  const weekdayNames = [
    'Sunday',
    'Monday',
    'Tuesday',
    'Wednesday',
    'Thursday',
    'Friday',
    'Saturday',
  ];
  return (
    <main className="commerce-shell discovery-shell">
      <CommerceSidebar active="insights" />
      <section className="commerce-content discovery-content">
        <header className="commerce-header">
          <div>
            <p>SOURCE LEDGER</p>
            <h1>Commerce research</h1>
          </div>
        </header>
        {query.queued && (
          <div className="commerce-alert commerce-success" role="status">
            Research job queued. The background worker will execute it when available.
          </div>
        )}
        {query.schedule === 'saved' && (
          <div className="commerce-alert commerce-success" role="status">
            Weekly research schedule saved.
          </div>
        )}
        {query.review === 'updated' && (
          <div className="commerce-alert commerce-success" role="status">
            Evidence review saved to the verification history.
          </div>
        )}
        {migrationMissing && (
          <div className="commerce-alert" role="alert">
            Apply the commerce catalogue and research engine migrations before using the research
            queue.
          </div>
        )}
        {decisionEngineMigrationMissing && (
          <div className="commerce-alert" role="alert">
            Apply the commerce decision-engine migration before queuing research with specialist
            execution history.
          </div>
        )}
        <section className="commerce-grid">
          <section className="commerce-panel">
            <div className="commerce-panel-heading">
              <div>
                <p>ON-DEMAND EXECUTION</p>
                <h2>Research a commerce question</h2>
              </div>
            </div>
            <p className="muted">
              The worker searches public sources, extracts page content when available, and saves
              cited observations. Retrieved information remains unverified until an owner reviews
              the source.
            </p>
            <dl className="commerce-connection-status">
              <div>
                <dt>Groq inference</dt>
                <dd className={readiness.groqConfigured ? 'status-connected' : 'status-warning'}>
                  {readiness.groqConfigured ? 'Configured' : 'Not configured'}
                </dd>
              </div>
              <div>
                <dt>Secondary model</dt>
                <dd
                  className={readiness.secondaryConfigured ? 'status-connected' : 'status-warning'}
                >
                  {readiness.secondaryConfigured ? 'Configured' : 'Not configured'}
                </dd>
              </div>
              <div>
                <dt>Tavily search</dt>
                <dd className={readiness.tavilyConfigured ? 'status-connected' : 'status-warning'}>
                  {readiness.tavilyConfigured ? 'Configured' : 'Not configured'}
                </dd>
              </div>
              <div>
                <dt>Optional SearXNG fallback</dt>
                <dd className={readiness.searxngConfigured ? 'status-connected' : 'status-warning'}>
                  {readiness.searxngConfigured ? 'Configured' : 'Not configured'}
                </dd>
              </div>
              <div>
                <dt>Selected search provider</dt>
                <dd>{readiness.searchProvider}</dd>
              </div>
              <div>
                <dt>Worker enabled</dt>
                <dd className={readiness.workerConfigured ? 'status-connected' : 'status-warning'}>
                  {readiness.workerConfigured ? 'Configured' : 'Not configured'}
                </dd>
              </div>
            </dl>
            <p className="commerce-form-note">
              A configured flag does not mean the separate worker process is running. Start it with{' '}
              <code>corepack pnpm worker:web:research</code>.
            </p>
            <form
              action="/api/commerce-intelligence/research/jobs"
              className="commerce-form commerce-form-layout"
              method="post"
            >
              <label>
                Research question
                <textarea
                  maxLength={500}
                  minLength={10}
                  name="research_question"
                  placeholder="What unmet customer needs are emerging for family matching apparel in South Africa?"
                  required
                />
              </label>
              <label>
                Geography
                <input defaultValue="South Africa" maxLength={100} name="geography" required />
              </label>
              <label>
                Link to product (optional)
                <select defaultValue="" name="product_id">
                  <option value="">No specific product</option>
                  {(products || []).map((product) => (
                    <option key={product.id} value={product.id}>
                      {product.name}
                    </option>
                  ))}
                </select>
              </label>
              <button className="commerce-primary" disabled={!schedulerReady} type="submit">
                Queue research
              </button>
              {!schedulerReady && (
                <p className="commerce-form-note">
                  Configure Tavily or optional SearXNG, an LLM, the worker flag, and database
                  migrations before queuing jobs.
                </p>
              )}
            </form>
          </section>
          <section className="commerce-panel">
            <div className="commerce-panel-heading">
              <div>
                <p>RECURRING RESEARCH</p>
                <h2>Weekly schedule</h2>
              </div>
            </div>
            <form
              action="/api/commerce-intelligence/research/schedule"
              className="commerce-form commerce-form-layout"
              method="post"
            >
              <label>
                Research day
                <select defaultValue={String(schedule?.weekly_day ?? 0)} name="weekly_day">
                  {weekdayNames.map((day, index) => (
                    <option key={day} value={index}>
                      {day}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Local start time
                <input
                  defaultValue={schedule?.weekly_time?.slice(0, 5) || '06:00'}
                  name="weekly_time"
                  required
                  type="time"
                />
              </label>
              <label>
                IANA time zone
                <input
                  defaultValue={schedule?.timezone || 'Africa/Johannesburg'}
                  maxLength={80}
                  name="timezone"
                  required
                />
              </label>
              <div className="commerce-form-actions">
                <button
                  className="commerce-primary"
                  disabled={!schedulerReady}
                  name="enabled"
                  type="submit"
                  value="true"
                >
                  Enable weekly research
                </button>
                <button
                  className="commerce-secondary"
                  disabled={!schedule}
                  name="enabled"
                  type="submit"
                  value="false"
                >
                  Pause schedule
                </button>
              </div>
            </form>
            <p className="commerce-form-note">
              {schedule?.enabled
                ? `Enabled. Next run: ${schedule.next_run_at ? new Date(schedule.next_run_at).toLocaleString('en-ZA', { timeZone: schedule.timezone }) : 'awaiting worker'}.`
                : 'Not enabled. Default schedule is Sunday at 06:00 Africa/Johannesburg; choose a day, time, and time zone above.'}
            </p>
          </section>
        </section>
        <section className="commerce-panel">
          <div className="commerce-panel-heading">
            <div>
              <p>PERSISTENT JOB QUEUE</p>
              <h2>Research execution history</h2>
            </div>
          </div>
          {jobsError && !migrationMissing ? (
            <div className="commerce-alert" role="alert">
              Research jobs could not be loaded.
            </div>
          ) : jobs?.length ? (
            <div className="commerce-research-list">
              {jobs.map((job) => (
                <article key={job.id}>
                  <div>
                    <strong>{job.research_question}</strong>
                    <small>
                      {job.status} · attempt {job.attempts}/{job.max_attempts}
                    </small>
                  </div>
                  {job.result_summary && <p>{job.result_summary}</p>}
                  {job.error_message && <p role="alert">{job.error_message}</p>}
                  {agentExecutionsError ? (
                    <small>
                      {decisionEngineMigrationMissing
                        ? 'Apply the commerce decision-engine migration to view specialist outputs.'
                        : 'Specialist execution history could not be loaded.'}
                    </small>
                  ) : (
                    agentExecutions
                      ?.filter((execution) => execution.job_id === job.id)
                      .map((execution) => (
                        <section className="commerce-agent-execution" key={execution.id}>
                          <div>
                            <strong>{execution.agent_name.replaceAll('_', ' ')}</strong>
                            <small>
                              {execution.status}
                              {execution.provider && execution.model
                                ? ` · ${execution.provider} / ${execution.model}`
                                : ''}
                            </small>
                          </div>
                          {execution.error_message && <p role="alert">{execution.error_message}</p>}
                          {execution.output && (
                            <details>
                              <summary>Structured agent output</summary>
                              <pre>{JSON.stringify(execution.output, null, 2)}</pre>
                            </details>
                          )}
                        </section>
                      ))
                  )}
                  <time>{new Date(job.created_at).toLocaleString('en-ZA')}</time>
                </article>
              ))}
            </div>
          ) : (
            <div className="commerce-empty compact">
              <p>No research jobs have been queued.</p>
            </div>
          )}
        </section>
        <section className="commerce-panel">
          <div className="commerce-panel-heading">
            <div>
              <p>SAVED WEEKLY OUTPUT</p>
              <h2>Commerce intelligence reports</h2>
            </div>
          </div>
          {reportsError ? (
            <div className="commerce-alert" role="alert">
              {['42P01', '42703', 'PGRST204', 'PGRST205'].includes(reportsError.code || '')
                ? 'Apply the commerce weekly-reports migration to store and view scheduled reports.'
                : 'Saved reports could not be loaded.'}
            </div>
          ) : reports?.length ? (
            <div className="commerce-research-list">
              {reports.map((report) => (
                <article key={report.id}>
                  <div>
                    <strong>{report.title}</strong>
                    <small>Email delivery: {report.delivery_status.replaceAll('_', ' ')}</small>
                  </div>
                  {report.delivery_error && <p role="alert">{report.delivery_error}</p>}
                  {report.delivered_at && (
                    <small>Sent {new Date(report.delivered_at).toLocaleString('en-ZA')}</small>
                  )}
                  <details>
                    <summary>Open saved report</summary>
                    <pre>{JSON.stringify(report.report, null, 2)}</pre>
                  </details>
                  <time>{new Date(report.created_at).toLocaleString('en-ZA')}</time>
                </article>
              ))}
            </div>
          ) : (
            <div className="commerce-empty compact">
              <p>No scheduled research reports have been saved.</p>
            </div>
          )}
        </section>
        {evidenceError ? (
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
                    {item.evidence_type || item.source_type} ·{' '}
                    {item.verification_status || 'unverified'} ·{' '}
                    {item.geography || 'Geography pending'}
                  </small>
                </div>
                <p>{item.observation}</p>
                {item.research_question && <small>Question: {item.research_question}</small>}
                {item.source_url && (
                  <a href={item.source_url} rel="noreferrer" target="_blank">
                    Open source ↗
                  </a>
                )}
                {reviewSchemaError ? (
                  <small>Apply the commerce decision-engine migration to review evidence.</small>
                ) : item.source_url && item.verification_status !== 'verified' ? (
                  <form
                    action="/api/commerce-intelligence/reviews/verification"
                    className="commerce-inline-review"
                    method="post"
                  >
                    <input name="recordType" type="hidden" value="evidence" />
                    <input name="recordId" type="hidden" value={item.id} />
                    <label>
                      Review note
                      <input maxLength={1000} minLength={1} name="note" required />
                    </label>
                    <select
                      defaultValue="verified"
                      name="status"
                      aria-label="Evidence review status"
                    >
                      <option value="verified">Mark source reviewed</option>
                      <option value="review_required">Needs further review</option>
                      <option value="unverified">Keep unverified</option>
                    </select>
                    <button className="commerce-secondary" type="submit">
                      Save review
                    </button>
                  </form>
                ) : null}
                <time>{new Date(item.observed_at).toLocaleString('en-ZA')}</time>
              </article>
            ))}
          </div>
        ) : (
          <div className="commerce-empty">
            <strong>No research observations recorded</strong>
            <p>Retrieved evidence is labelled unverified until the source page is reviewed.</p>
          </div>
        )}
      </section>
    </main>
  );
}
