import { callbackPath, completionPage } from '@/lib/inksett-mail/gmail.mjs';
import { mailEnabled, mailbox, mailOwner, shopFromProof } from '@/lib/inksett-mail/printly';
export const runtime = 'nodejs';
export async function GET(req: Request) {
  const headers = new Headers({
    'Cache-Control': 'no-store, private',
    'Referrer-Policy': 'no-referrer',
    'X-Robots-Tag': 'noindex,nofollow',
    'Content-Security-Policy':
      "default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",
  });
  if (!mailEnabled(req)) return new Response(null, { status: 404, headers });
  const q = new URL(req.url).searchParams;
  const state = q.get('state') || '',
    cookies = req.headers.get('cookie') || '',
    code = q.get('code') || '';
  if (q.has('done') && !state && !code) {
    headers.set('Content-Type', 'text/html; charset=utf-8');
    return new Response(completionPage(q.get('done') === '1'), { headers });
  }
  const proof = mailbox();
  let ok = false;
  try {
    const account = proof.callbackAccount(state, cookies);
    const owner = await mailOwner(shopFromProof(account), account);
    if (owner) ok = await mailbox(owner.admin).finish(owner.scope, { state, cookies, code });
  } catch {
    /* No logging of codes or grants. */
  }
  headers.set('Set-Cookie', proof.clearCookie(state));
  headers.set('Location', callbackPath + '?done=' + (ok ? '1' : '0'));
  return new Response(null, { status: 303, headers });
}
