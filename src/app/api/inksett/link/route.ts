import { getStaffContext, jsonError, jsonOk } from '@/lib/api';
import { hash, secret } from '@/lib/inksett-device.mjs';
import { readJsonBody } from '@/lib/request-body';
import { z } from 'zod';
export const runtime = 'nodejs';
const request = z
  .object({ action: z.enum(['create', 'revoke']), shopId: z.string().uuid().nullable() })
  .strict();
export async function POST(req: Request) {
  if (
    process.env.INKSETT_DESK_ENABLED !== '1' ||
    process.env.PRINTLY_ISOLATED_TEST === '1' ||
    process.env.NEXT_PUBLIC_PRINTLY_ISOLATED_TEST === '1'
  )
    return jsonError(404, 'disabled', 'Desk is disabled.');
  const parsed = request.safeParse(await readJsonBody(req));
  if (!parsed.success) return jsonError(422, 'input', 'Invalid request.');
  const { action, shopId } = parsed.data;
  const staff = await getStaffContext({ allowExpired: true });
  const denied = () =>
    jsonError(403, 'forbidden', 'Only the receiving owner or subscription admin can pair a phone.');
  if (!staff?.profile || staff.membershipError) return denied();
  const { admin, user } = staff;
  if (shopId) {
    if (staff.isAdmin || !staff.allShopIds.includes(shopId)) return denied();
    const { data } = await admin.from('shops').select('owner_id,status').eq('id', shopId).maybeSingle();
    if (!data || data.owner_id !== user.id || (action === 'create' && data.status !== 'active'))
      return denied();
  } else if (!staff.isAdmin) return denied();
  const account = shopId ? 'shop:' + shopId : 'admin:' + user.id;
  const fail = () => jsonError(503, 'desk', 'Could not change pairing. Check configuration.');
  const { error } = await admin.from('inksett_devices').delete().eq('account', account);
  if (error) return fail();
  const headers = { 'Cache-Control': 'private, no-store' };
  if (action === 'revoke') return jsonOk({ ok: true }, { headers });
  const code = secret(),
    expires = Date.now() + 300000;
  const result = await admin
    .from('inksett_devices')
    .insert({
      account,
      actor_id: user.id,
      shop_id: shopId,
      code_hash: hash('pair:' + code),
      can_confirm: process.env.INKSETT_DESK_APPROVALS === '1',
      expires: new Date(expires).toISOString(),
    });
  return result.error ? fail() : jsonOk({ code, expires }, { headers });
}
