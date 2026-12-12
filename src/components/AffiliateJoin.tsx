'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { createBrowserSupabase } from '@/lib/supabase-client';
import { passwordPolicyError } from '@/lib/password-policy';
import { SHOP_SIGNUP_POLICY_REVISION } from '@/lib/shop-signup-consent';

/** Isolated QA only; the live programme remains disabled. */
export function AffiliateJoin() {
  const [mode, setMode] = useState<'signup' | 'login'>('signup');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [consent, setConsent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [result, setResult] = useState<{ code: string; url: string; status: string } | null>(null);
  useEffect(() => {
    const verification = new URLSearchParams(window.location.search).get('verification');
    if (verification === 'complete') { setMode('login'); setMessage('Email verified. Sign in and agree to the policies to finish registration.'); }
    if (verification === 'failed') { setMode('login'); setMessage('The verification link could not be completed. Try opening it in the browser used to sign up.'); }
  }, []);

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setMessage('');
    if (!consent) { setMessage('Please agree to the terms and privacy policy to join.'); return; }
    if (mode === 'signup') {
      const error = passwordPolicyError(password);
      if (error) { setMessage(error); return; }
    }
    setBusy(true);
    try {
      const supabase = createBrowserSupabase();
      const outcome = mode === 'signup'
        ? await supabase.auth.signUp({ email: email.trim(), password, options: { emailRedirectTo: `${window.location.origin}/affiliate/auth/callback` } })
        : await supabase.auth.signInWithPassword({ email: email.trim(), password });
      if (outcome.error) { setMessage('Could not authenticate. Check your details or verify your email and try again.'); return; }
      if (!outcome.data.session) {
        setMessage('If your email can be registered, check your inbox to verify it. Then return here and sign in to complete registration.');
        return;
      }
      const response = await fetch('/api/affiliate/register', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ policy_consent: true, policy_revision: SHOP_SIGNUP_POLICY_REVISION }),
      });
      const data = await response.json();
      if (!response.ok) { setMessage(data?.error?.message || 'Could not complete registration. Please try again.'); return; }
      setResult(data);
    } catch { setMessage('Could not reach the service. Please try again.'); }
    finally { setBusy(false); }
  }

  return <main id="main-content" className="min-h-screen bg-orange-50/40 px-5 py-12 text-neutral-900">
    <div className="mx-auto max-w-xl">
      <Link href="/affiliate" className="text-sm font-bold text-orange-700">← Back to affiliate preview</Link>
      <div className="mt-6 rounded-3xl border border-orange-100 bg-white p-6 shadow-sm sm:p-10">
        <p className="text-xs font-bold uppercase tracking-widest text-orange-700">Isolated test programme</p>
        <h1 className="mt-3 text-3xl font-extrabold tracking-tight">{mode === 'signup' ? 'Join as an affiliate' : 'Affiliate sign in'}</h1>
        <p className="mt-3 text-sm leading-6 text-neutral-600">Test accounts and links only. Earnings and payouts are not active.</p>
        {result ? <div className="mt-6 space-y-3 rounded-2xl border border-orange-100 bg-orange-50 p-5">
          <p className="font-bold">{result.status === 'active' ? 'Your test referral code' : 'Your test affiliate account is suspended'}</p>
          <p className="break-all font-mono">{result.code}</p>
          <p className="break-all text-sm">{result.url}</p>
          <p className="text-sm text-neutral-600">This link works only on the test site. No real commission or payout is generated.</p><Link href="/affiliate/dashboard" className="inline-block font-bold text-orange-700 underline">View test dashboard</Link>
        </div> : <form onSubmit={submit} className="mt-6 space-y-4">
          <div><label htmlFor="affiliate-email" className="label">Email</label><input id="affiliate-email" type="email" autoComplete="email" className="input" value={email} onChange={e => setEmail(e.target.value)} required /></div>
          <div><label htmlFor="affiliate-password" className="label">Password</label><input id="affiliate-password" type="password" autoComplete={mode === 'signup' ? 'new-password' : 'current-password'} className="input" value={password} onChange={e => setPassword(e.target.value)} required />{mode === 'signup' && <p className="mt-1 text-xs text-neutral-500">At least 12 characters.</p>}</div>
          <label className="flex items-start gap-3 text-sm leading-6"><input className="mt-1 h-4 w-4" type="checkbox" checked={consent} onChange={e => setConsent(e.target.checked)} required /><span>I agree to the <Link className="font-bold text-orange-700 underline" href="/terms" target="_blank">terms and conditions</Link> and <Link className="font-bold text-orange-700 underline" href="/privacy" target="_blank">privacy policy</Link>.</span></label>
          {message && <p role="status" className="rounded-xl bg-orange-50 p-3 text-sm text-orange-900">{message}</p>}
          <button disabled={busy || !consent} className="btn btn-primary h-12 w-full" type="submit">{busy ? 'Please wait…' : mode === 'signup' ? 'Create test account' : 'Sign in and continue'}</button>
        </form>}
        {!result && <button type="button" className="mt-5 text-sm font-bold text-orange-700 underline" onClick={() => { setMode(mode === 'signup' ? 'login' : 'signup'); setMessage(''); }}>{mode === 'signup' ? 'Already registered? Sign in' : 'Need an account? Sign up'}</button>}
      </div>
    </div>
  </main>;
}
