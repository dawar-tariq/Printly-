import { getStaffContext, jsonError, jsonOk } from '@/lib/api';

/** Isolated QA read-only progress; it never calculates or grants rewards. */
export async function GET() {
  if (process.env.PRINTLY_ISOLATED_TEST !== '1') return jsonError(404, 'unavailable', 'Referral programme is not available.');
  const staff = await getStaffContext({ allowExpired: true });
  if (!staff) return jsonError(401, 'sign_in_required', 'Sign in to your shop account.');
  if (staff.membershipError) return jsonError(503, 'unavailable', 'Could not check shop access.');
  if (staff.isAdmin || !staff.shopIds.length) return jsonError(403, 'owner_required', 'Only an approved shop owner can view referral progress.');
  try {
    const { data, error } = await staff.admin.rpc('program_owner_test_progress', { p_shop_id: staff.shopIds[0], p_actor: staff.user.id });
    if (error?.message?.includes('APPROVED_OWNER_REQUIRED')) return jsonError(403, 'owner_required', 'Only an approved shop owner can view referral progress.');
    if (!error && Number.isSafeInteger(data?.attributed_shops) && Number.isSafeInteger(data?.currently_qualified_shops) && data.currently_qualified_shops >= 0 && data.currently_qualified_shops <= data.attributed_shops) {
      return jsonOk({ attributedShops: data.attributed_shops, qualifiedShops: data.currently_qualified_shops }, { headers: { 'Cache-Control': 'private, no-store' } });
    }
  } catch { /* Fail closed; never substitute an illustrative number for real data. */ }
  return jsonError(503, 'unavailable', 'Could not load referral progress. Please try again.');
}
