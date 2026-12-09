import CommerceSidebar from '@/components/commerce-sidebar';

export default function CommerceSettingsPage() {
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
                <p>SUPABASE</p>
                <h2>Database connection</h2>
              </div>
            </div>
            <div className="commerce-empty compact">
              <p>
                Connection status is verified from the configured browser and server environment
                variables at runtime.
              </p>
            </div>
          </section>
          <aside className="commerce-panel">
            <p>PRIMARY MARKET</p>
            <h2>South Africa</h2>
            <p className="muted">Currency: ZAR</p>
            <p>RESEARCH COVERAGE</p>
            <h2>South Africa + international</h2>
          </aside>
        </div>
      </section>
    </main>
  );
}
