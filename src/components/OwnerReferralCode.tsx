'use client';

import { useState } from 'react';

type Code = { code: string; url: string };
export function OwnerReferralCode() {
  const [result, setResult] = useState<Code | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  async function getCode() {
    setBusy(true); setError('');
    try {
      const response = await fetch('/api/shop/referral-code', { method: 'POST', cache: 'no-store' });
      const data = await response.json();
      if (!response.ok) { setError(data?.error?.message || 'Could not get your test code.'); return; }
      if (typeof data.code !== 'string' || !/^[A-Z0-9]{12,32}$/.test(data.code) || typeof data.url !== 'string') throw new Error();
      // Reject malformed or unexpected URLs before presenting a share link.
      const url = new URL(data.url);
      if (url.origin !== 'https://printly-native-test.vercel.app' || url.pathname !== '/shop/signup' || url.searchParams.get('referral') !== data.code || [...url.searchParams.keys()].length !== 1) throw new Error();
      setResult({ code: data.code, url: url.toString() });
    } catch { setError('Could not get your test code. Please try again.'); }
    finally { setBusy(false); }
  }
  async function copy() {
    if (!result) return;
    try { await navigator.clipboard.writeText(result.url); setCopied(true); }
    catch { setError('Could not copy automatically. Select and copy the link below.'); }
  }
  return <section aria-labelledby="test-code-title" className="mt-4 rounded-2xl border border-orange-200 bg-white p-5">
    <h2 id="test-code-title" className="text-base font-extrabold">Your test referral code</h2>
    <p className="mt-2 text-sm text-neutral-600">For testing only. A signup using this link is recorded in the test database; no reward or payment is created.</p>
    {!result ? <button type="button" onClick={getCode} disabled={busy} className="mt-4 rounded-full bg-orange-600 px-5 py-2.5 text-sm font-bold text-white disabled:opacity-60">{busy ? 'Getting code…' : 'Get test referral code'}</button> : <div className="mt-4 space-y-3">
      <p className="text-sm">Code: <strong className="break-all font-mono">{result.code}</strong></p>
      <label className="block text-sm font-bold" htmlFor="test-referral-link">Test signup link</label>
      <input id="test-referral-link" className="w-full rounded-xl border border-neutral-300 px-3 py-2 text-sm" readOnly value={result.url} onFocus={(event) => event.currentTarget.select()} />
      <button type="button" onClick={copy} className="rounded-full border border-orange-300 px-4 py-2 text-sm font-bold text-orange-800">{copied ? 'Copied' : 'Copy link'}</button>
    </div>}
    {error && <p role="alert" className="mt-3 text-sm text-red-700">{error}</p>}
  </section>;
}
