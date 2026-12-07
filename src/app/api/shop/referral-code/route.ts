import { getStaffContext, jsonError, jsonOk } from '@/lib/api';
import { ISOLATED_TEST_SITE } from '@/lib/isolated-test-environment.mjs';

/** Test-only: the actor and shop come exclusively from the verified session. */
export async function POST() {
  if (process.env.PRINTLY_ISOLATED_TEST !== '1') return jsonError(404, 'unavailable', 'Referral programme is not available.');
  const staff = await getStaffContext({ allowExpired: true });
  if (!staff) return jsonError(401, 'sign_in_required', 'Sign in to your shop account.');
  if (staff.membershipError) return jsonError(503, 'unavailable', 'Could not check shop access. Please try again.');
  if (staff.isAdmin || !staff.shopIds.length) return jsonError(403, 'owner_required', 'Only an approved shop owner can get a referral code.');
  try {
    // The RPC checks the actor owns this shop and that it is approved/active.
    const { data, error } = await staff.admin.rpc('program_owner_code', { p_shop_id: staff.shopIds[0], p_actor: staff.user.id });
    if (error?.message?.includes('APPROVED_OWNER_REQUIRED')) return jsonError(403, 'owner_required', 'Only an approved shop owner can get a referral code.');
    if (!error && typeof data === 'string' && /^[A-Z0-9]{12,32}$/.test(data)) {
      const url = new URL('/shop/signup', ISOLATED_TEST_SITE);
      url.searchParams.set('referral', data);
      return jsonOk({ code: data, url: url.toString() }, { headers: { 'Cache-Control': 'private, no-store' } });
    }
  } catch { /* The idempotent RPC may have succeeded; retry safely. */ }
  return jsonError(503, 'unavailable', 'Could not get your test referral code. Please try again.');
}
