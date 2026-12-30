import { z } from 'zod';
import { getSessionProfile, jsonError, jsonOk } from '@/lib/api';
import { readJsonBody } from '@/lib/request-body';
import { createAdminSupabase } from '@/lib/supabase';

// QA only: this records an external payment; it does not transfer money.
const input = z.object({
  affiliate_id: z.string().uuid(), request_key: z.string().uuid(),
  amount_paise: z.number().int().positive().max(100_000_000),
  method: z.enum(['bank', 'upi']), reference: z.string().trim().min(6).max(100),
  note: z.string().trim().max(500).default(''),
}).strict();
export async function POST(req: Request) {
  if (process.env.PRINTLY_ISOLATED_TEST !== '1') return jsonError(404, 'unavailable', 'Affiliate payouts are unavailable.');
  const session = await getSessionProfile();
  if (!session || session.profile?.role !== 'admin') return jsonError(403, 'forbidden', 'Admin only.');
  const parsed = input.safeParse(await readJsonBody(req));
  if (!parsed.success) return jsonError(422, 'validation', 'Check the payout details and try again.');
  const d = parsed.data;
  try {
    const { data, error } = await createAdminSupabase().rpc('program_record_affiliate_payout', {
      p_actor: session.user.id, p_affiliate: d.affiliate_id, p_amount: d.amount_paise,
      p_method: d.method, p_reference: d.reference, p_note: d.note, p_request_key: d.request_key,
    });
    if (error?.message?.includes('INSUFFICIENT_COMMISSION_BALANCE')) return jsonError(409, 'insufficient_balance', 'The payout exceeds the available commission balance.');
    if (error?.message?.includes('PAYOUT_REQUEST_CONFLICT')) return jsonError(409, 'request_conflict', 'This payout request was already used with different details.');
    if (error?.code === '23505') return jsonError(409, 'duplicate_payout', 'This payment reference or request was already recorded.');
    if (!error && data && typeof data.id === 'string') return jsonOk({ payout: data }, { headers: { 'Cache-Control': 'private, no-store' } });
  } catch { /* The same request key can be retried after an uncertain response. */ }
  return jsonError(503, 'unavailable', 'The payout could not be confirmed. Retry with the same request.');
}
