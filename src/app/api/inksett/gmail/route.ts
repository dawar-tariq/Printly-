import { z } from 'zod';
import { jsonError, jsonOk } from '@/lib/api';
import { readBodyBytes } from '@/lib/request-body';
import { mailEnabled, mailbox, mailOwner, sameSite } from '@/lib/inksett-mail/printly';
import { readInbox, type InboxItem } from '@/lib/inksett-mail/inbox';
import { eligible } from '@/lib/inksett-mail/credit-email.mjs';
export const runtime = 'nodejs';
const id = z.string().uuid().nullable();
const input = z.union([
  z.object({ action: z.enum(['status', 'check', 'disconnect']), shopId: id }).strict(),
  z
    .object({
      action: z.literal('connect'),
      shopId: id,
      consent: z.literal(true),
      sender: z.string().max(240),
      last4: z
        .string()
        .regex(/^(?:\d{4})?$/)
        .optional(),
    })
    .strict(),
]);
export async function POST(req: Request) {
  if (!mailEnabled(req)) return jsonError(404, 'disabled', 'Gmail checks are disabled.');
  if (!sameSite(req)) return jsonError(403, 'origin', 'Open the receiving dashboard.');
  const bad = () => jsonError(422, 'input', 'Check the sender and your consent.');
  let raw;
  try {
    raw = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(await readBodyBytes(req, 2048)));
  } catch {
    return bad();
  }
  const parsed = input.safeParse(raw);
  if (!parsed.success) return bad();
  const b = parsed.data;
  try {
    const owner = await mailOwner(b.shopId);
    if (!owner)
      return jsonError(
        403,
        'forbidden',
        'Only the receiving shop owner or subscription admin can manage these alerts.',
      );
    const { admin, scope } = owner,
      mail = mailbox(admin);
    const headers = new Headers({ 'Cache-Control': 'no-store, private', 'Referrer-Policy': 'no-referrer' });
    if (b.action === 'connect') {
      const result = await mail.begin(scope, b);
      if (!('cookie' in result) || !result.cookie) throw Error('missing cookie');
      headers.set('Set-Cookie', result.cookie);
      return jsonOk({ url: result.url }, { headers });
    }
    if (b.action === 'disconnect') return jsonOk(await mail.remove(scope), { headers });
    const rows = await readInbox(admin, scope.shopId);
    const status = await mail.status(scope, rows, b.action === 'check');
    const pendingRows = status.connected
      ? eligible(rows, scope.upi, Date.now())
          .slice(0, 80)
          .map(({ id, number, amount, reviewPath }: InboxItem) => ({ id, number, amount, reviewPath }))
      : [];
    return jsonOk({ ...status, pendingRows }, { headers });
  } catch (e) {
    if (
      e instanceof Error &&
      'expose' in e &&
      e.expose === true &&
      'status' in e &&
      typeof e.status === 'number'
    )
      return jsonError(e.status, 'gmail', e.message);
    return jsonError(503, 'gmail', 'Email checks are unavailable. Review payments directly in the bank.');
  }
}
