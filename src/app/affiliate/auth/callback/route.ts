import { NextResponse } from 'next/server';
import { createServerSupabase } from '@/lib/supabase';
import { ISOLATED_TEST_SITE } from '@/lib/isolated-test-environment.mjs';

// The PKCE verifier stays in the browser that requested verification.
export async function GET(req: Request) {
  if (process.env.PRINTLY_ISOLATED_TEST !== '1') return new Response(null, { status: 404 });
  const code = new URL(req.url).searchParams.get('code');
  let ok = false;
  if (code) {
    try { const supabase = await createServerSupabase(); const { error } = await supabase.auth.exchangeCodeForSession(code); ok = !error; } catch { /* Do not expose the code or provider error. */ }
  }
  const target = new URL('/affiliate/join', ISOLATED_TEST_SITE);
  target.searchParams.set('verification', ok ? 'complete' : 'failed');
  return NextResponse.redirect(target, { headers: { 'Cache-Control': 'private, no-store', 'Referrer-Policy': 'no-referrer' } });
}
