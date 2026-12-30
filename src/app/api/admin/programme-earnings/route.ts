import { getSessionProfile, jsonError, jsonOk } from '@/lib/api';
import { createAdminSupabase } from '@/lib/supabase';

// Read-only, isolated QA report. Manual payments are made outside the system.
export async function GET(req: Request) {
  if (process.env.PRINTLY_ISOLATED_TEST !== '1') return jsonError(404, 'unavailable', 'Programme report unavailable.');
  const session = await getSessionProfile();
  if (!session || session.profile?.role !== 'admin') return jsonError(403, 'forbidden', 'Admin only.');
  const params = new URL(req.url).searchParams;
  const month = params.get('month');
  const rawOffset = params.get('offset') ?? '0';
  if (!month || !/^(20[2-9]\d)-(0[1-9]|1[0-2])$/.test(month) || !/^(0|[1-9]\d{0,5})$/.test(rawOffset) || Number(rawOffset) > 100000)
    return jsonError(422, 'validation', 'Choose a valid month and page.');
  const offset = Number(rawOffset);
  try {
    const { data, error } = await createAdminSupabase().rpc('program_monthly_earnings', { p_actor: session.user.id, p_month: `${month}-01`, p_offset: offset });
    if (!error && data && Array.isArray(data.records) && data.records.length <= 101 && data.offset === offset && data.records.every((r: any) =>
      ['affiliate', 'owner'].includes(r.kind) && typeof r.recipient_id === 'string' && (r.recipient_email === null || typeof r.recipient_email === 'string') &&
      Number.isSafeInteger(r.earnings_count) && r.earnings_count >= 0 && Number.isSafeInteger(r.earned_paise) && r.earned_paise >= 0)) {
      return jsonOk({ records: data.records.slice(0, 100), hasMore: data.records.length > 100, offset }, { headers: { 'Cache-Control': 'private, no-store' } });
    }
  } catch { /* Never display a fabricated balance on failure. */ }
  return jsonError(503, 'unavailable', 'Could not load the earnings report.');
}
