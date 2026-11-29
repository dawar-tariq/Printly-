import { getSessionProfile, jsonError, jsonOk } from '@/lib/api';
import { createAdminSupabase } from '@/lib/supabase';
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export async function GET(req: Request) {
  if (process.env.PRINTLY_ISOLATED_TEST !== '1') return jsonError(404, 'unavailable', 'Programme report unavailable.');
  const session = await getSessionProfile();
  if (!session || session.profile?.role !== 'admin') return jsonError(403, 'forbidden', 'Admin only.');
  const q = new URL(req.url).searchParams, kind=q.get('kind'), recipient=q.get('recipient'), shop=q.get('shop'), month=q.get('month'), raw=q.get('offset') ?? '0';
  if (!['affiliate','owner'].includes(kind ?? '') || !recipient || !uuid.test(recipient) || (kind==='owner' ? !shop || !uuid.test(shop) : shop !== null) || !month || !/^20[2-9]\d-(0[1-9]|1[0-2])$/.test(month) || !/^(0|[1-9]\d{0,5})$/.test(raw) || Number(raw)>100000) return jsonError(422, 'validation', 'Invalid recipient or report period.');
  try {
    const { data, error } = await createAdminSupabase().rpc('program_recipient_monthly_detail', { p_actor:session.user.id,p_kind:kind,p_recipient:recipient,p_referring_shop:shop,p_month:`${month}-01`,p_offset:Number(raw) });
    if (error?.message?.includes('RECIPIENT_NOT_FOUND')) return jsonError(404, 'not_found', 'Recipient not found.');
    if (!error && data?.profile && Number.isSafeInteger(data.profile.referred_shops) && Array.isArray(data.entries) && data.entries.length<=51 && data.offset===Number(raw) && data.entries.every((e: any) => typeof e.purchase_id==='string' && typeof e.shop_name==='string' && typeof e.term==='string' && typeof e.recorded_at==='string' && [10,30].includes(e.rate_percent) && Number.isSafeInteger(e.payment_paise) && e.payment_paise>=0 && Number.isSafeInteger(e.commission_paise) && e.commission_paise>=0)) {
      let paymentDetails = null;
      if (kind==='affiliate') {
        const payment = await createAdminSupabase().rpc('program_admin_affiliate_payment_details', {p_actor:session.user.id,p_affiliate:recipient});
        if (payment.error || (payment.data !== null && (typeof payment.data?.account_name !== 'string' || typeof payment.data?.upi_id !== 'string' || typeof payment.data?.updated_at !== 'string'))) return jsonError(503,'unavailable','Could not load recipient details.');
        paymentDetails = payment.data;
      }
      return jsonOk({profile:data.profile,entries:data.entries.slice(0,50),hasMore:data.entries.length>50,offset:Number(raw),paymentDetails}, {headers:{'Cache-Control':'private, no-store'}});
    }
  } catch { /* Fail closed, no sample values. */ }
  return jsonError(503, 'unavailable', 'Could not load recipient details.');
}
