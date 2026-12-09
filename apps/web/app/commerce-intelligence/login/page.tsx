'use client';

import { useState } from 'react';
import { createClient } from '@/lib/supabase/client';
import { getSupabaseConfig } from '@/lib/supabase/config';
import '../commerce-intelligence.css';

export default function CommerceLoginPage() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const configured = Boolean(getSupabaseConfig());

  async function signIn(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setMessage('');
    try {
      const supabase = createClient();
      const { error } = await supabase.auth.signInWithPassword({ email, password });
      if (error) throw error;
      window.location.assign('/commerce-intelligence');
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Sign-in failed.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="commerce-login">
      <form className="login-card" onSubmit={signIn}>
        <div className="commerce-brand">
          <span className="brand-glyph">ZH</span>
          <span>
            <strong>ZAR HORIZON</strong>
            <small>COMMERCE INTELLIGENCE</small>
          </span>
        </div>
        <h1>Sign in to the command centre</h1>
        <p>Use an authorised Zar Horizon Supabase account.</p>
        {!configured && (
          <div className="commerce-alert">
            Supabase is not configured. Add <code>NEXT_PUBLIC_SUPABASE_URL</code> and
            <code> NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY</code>, then apply the migration.
          </div>
        )}
        <label>
          Email
          <input
            type="email"
            required
            value={email}
            onChange={(event) => setEmail(event.target.value)}
          />
        </label>
        <label>
          Password
          <input
            type="password"
            required
            value={password}
            onChange={(event) => setPassword(event.target.value)}
          />
        </label>
        {message && <div className="commerce-alert">{message}</div>}
        <button className="commerce-primary" disabled={busy || !configured} type="submit">
          {busy ? 'Signing in...' : 'Sign in'}
        </button>
      </form>
    </main>
  );
}
