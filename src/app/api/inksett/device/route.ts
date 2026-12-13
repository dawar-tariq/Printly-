import { jsonError, jsonOk } from '@/lib/api';
import { createAdminSupabase } from '@/lib/supabase';
import { readBodyBytes } from '@/lib/request-body';
import { hash, norm, referenceOK, verifyDevice } from '@/lib/inksett-device.mjs';
import { z } from 'zod';
import { readInbox } from '@/lib/inksett-mail/inbox';
import { mailEnabled, mailbox, receivingScope } from '@/lib/inksett-mail/printly';
import { phoneSignals } from '@/lib/inksett-mail/gmail.mjs';
export const runtime = 'nodejs';
const base = { nonce: z.string().min(20).max(48), ts: z.number().int() };
const deviceId = z.string().uuid();
const input = z.discriminatedUnion('op', [
  z
    .object({
      ...base,
      op: z.literal('pair'),
      key: z.string().min(70).max(220),
      code: z.string().regex(/^[A-Za-z0-9_-]{32}$/),
    })
    .strict(),
  z.object({ ...base, op: z.literal('inbox'), deviceId }).strict(),
  z.object({ ...base, op: z.literal('unlink'), deviceId }).strict(),
  z
    .object({
      ...base,
      op: z.literal('confirm'),
      deviceId,
      orderId: z.string().uuid(),
      amount: z.number().int().positive(),
      upi: z.string().max(110),
      checked: z.literal(true),
      reference: z.string().max(40),
    })
    .strict(),
]);
const deny = () => jsonError(403, 'access', 'Invalid or expired phone access.');
const retry = () => jsonError(503, 'retry', 'Review queue unavailable.');
const ok = (data: unknown) => jsonOk(data, { headers: { 'Cache-Control': 'private, no-store' } });
const columns = 'id,actor_id,shop_id,phone_key,can_confirm,expires';
export async function POST(req: Request) {
  if (
    process.env.INKSETT_DESK_ENABLED !== '1' ||
    process.env.PRINTLY_ISOLATED_TEST === '1' ||
    process.env.NEXT_PUBLIC_PRINTLY_ISOLATED_TEST === '1'
  )
    return deny();
  let raw: string;
  try {
    raw = new TextDecoder('utf-8', { fatal: true }).decode(await readBodyBytes(req, 4096));
    JSON.parse(raw);
  } catch {
    return deny();
  }
  const parsed = input.safeParse(JSON.parse(raw));
  if (!parsed.success) return deny();
  const b = parsed.data,
    now = Date.now(),
    stamp = new Date(now).toISOString(),
    signature = req.headers.get('x-inksett-signature');
  if (!signature || Math.abs(b.ts - now) > 120000) return deny();
  const admin = createAdminSupabase();
  if (b.op === 'pair' && !verifyDevice(raw, b.key, signature)) return deny();
  const query = admin.from('inksett_devices');
  const { data: d, error } =
    b.op === 'pair'
      ? await query
          .update({
            code_hash: null,
            phone_key: b.key,
            last_seen: stamp,
            expires: new Date(now + 604800000).toISOString(),
          })
          .eq('code_hash', hash('pair:' + b.code))
          .is('phone_key', null)
          .gt('expires', stamp)
          .select(columns)
          .maybeSingle()
      : await query.select(columns).eq('id', b.deviceId).gt('expires', stamp).maybeSingle();
  if (error || !d?.phone_key || !verifyDevice(raw, d.phone_key, signature)) return deny();
  if (b.op !== 'pair') {
    const use = await admin.from('inksett_nonces').insert({ device_id: d.id, nonce_hash: hash(b.nonce) });
    if (use.error)
      return use.error.code === '23505' ? jsonError(409, 'used', 'Refresh before retrying.') : retry();
    if (b.op === 'unlink') {
      const result = await admin.from('inksett_devices').delete().eq('id', d.id);
      return result.error ? retry() : ok({ ok: true });
    }
    if (Math.random() < 0.05)
      await admin
        .from('inksett_nonces')
        .delete()
        .lt('created_at', new Date(now - 600000).toISOString());
  }
  const { data: profile } = await admin.from('profiles').select('role').eq('id', d.actor_id).maybeSingle();
  const shopId = d.shop_id;
  if (!profile || (shopId ? profile.role === 'admin' : profile.role !== 'admin')) return deny();
  let name = 'Printly';
  if (shopId) {
    const [shop, staff] = await Promise.all([
      admin.from('shops').select('name,owner_id,status').eq('id', shopId).maybeSingle(),
      admin
        .from('shop_staff')
        .select('shop_id')
        .eq('shop_id', shopId)
        .eq('user_id', d.actor_id)
        .maybeSingle(),
    ]);
    if (!staff.data || shop.data?.owner_id !== d.actor_id || shop.data?.status !== 'active') return deny();
    name = shop.data!.name;
  }
  const canApprove = d.can_confirm === true && process.env.INKSETT_DESK_APPROVALS === '1';
  const account = {
    deviceId: d.id,
    name,
    kind: shopId ? 'order' : 'subscription',
    demo: false,
    canApprove,
    expires: Date.parse(d.expires),
  };
  if (b.op === 'pair') return ok(account);
  if (b.op === 'confirm') {
    if (!canApprove) return deny();
    const ref = norm(b.reference);
    if (!referenceOK(ref)) return jsonError(422, 'reference', 'Check the bank reference.');
    const decision = await admin.rpc('inksett_approve', {
      p_device: d.id,
      p_id: b.orderId,
      p_paise: b.amount,
      p_payee: b.upi,
      p_ref: ref,
      p_checked: b.checked,
    });
    return decision.error || decision.data !== true
      ? jsonError(409, 'review', 'Check this report in Printly.')
      : ok({ ok: true });
  }
  const touch = await admin
    .from('inksett_devices')
    .update({ last_seen: stamp })
    .eq('id', d.id)
    .gt('expires', stamp)
    .select('id')
    .maybeSingle();
  if (!touch.data) return deny();
  let rows;
  try {
    rows = await readInbox(admin, shopId);
  } catch {
    return retry();
  }
  const visible = rows.slice(0, 80);
  if (!mailEnabled(req)) return ok({ ...account, rows: visible });
  let signals;
  try {
    const scope = await receivingScope(admin, d.actor_id, shopId);
    if (!scope) return deny();
    signals = phoneSignals(await mailbox(admin).status(scope, rows), visible);
  } catch {
    signals = { rows: visible, gmail: { issue: 'unavailable', connected: false, enabled: true } };
  }
  // Revocations during a slow Google request win.
  const live = await admin
    .from('inksett_devices')
    .select('id')
    .eq('id', d.id)
    .eq('actor_id', d.actor_id)
    .gt('expires', new Date().toISOString())
    .maybeSingle();
  if (!live.data) return deny();
  return ok({ ...account, ...signals });
}
