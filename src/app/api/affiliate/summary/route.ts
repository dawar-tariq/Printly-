import { getSessionProfile, jsonError, jsonOk } from '@/lib/api';
import { createAdminSupabase } from '@/lib/supabase';
import { ISOLATED_TEST_SITE } from '@/lib/isolated-test-environment.mjs';

export async function GET() {
  if (process.env.PRINTLY_ISOLATED_TEST !== '1') return jsonError(404, 'unavailable', 'Affiliate programme is not available.');
  const session = await getSessionProfile();
  if (!session) return jsonError(401, 'sign_in_required', 'Sign in to your affiliate account.');
  try {
    const { data, error } = await createAdminSupabase().rpc('program_affiliate_test_summary', { p_actor: session.user.id });
    if (error?.message?.includes('AFFILIATE_NOT_FOUND')) return jsonError(404, 'not_registered', 'Complete affiliate registration first.');
    if (!error && data && typeof data.code === 'string' && /^[A-Z0-9]{12,32}$/.test(data.code) && ['active','suspended'].includes(data.status) &&
      [data.referred_shops,data.earned_paise,data.paid_paise].every((n: unknown) => typeof n === 'number' && Number.isSafeInteger(n) && n >= 0) && data.paid_paise <= data.earned_paise) {
      const url = new URL('/shop/signup', ISOLATED_TEST_SITE); url.searchParams.set('referral', data.code);
      return jsonOk({ code:data.code, status:data.status, url:url.toString(), referredShops:data.referred_shops, earnedPaise:data.earned_paise, paidPaise:data.paid_paise, availablePaise:data.earned_paise-data.paid_paise }, { headers:{ 'Cache-Control':'private, no-store' } });
    }
  } catch { /* Never replace an unavailable balance with a sample or zero. */ }
  return jsonError(503, 'unavailable', 'Could not load affiliate activity. Please try again.');
}
