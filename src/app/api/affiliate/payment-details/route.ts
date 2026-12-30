import { getSessionProfile, jsonError, jsonOk } from '@/lib/api';
import { createAdminSupabase } from '@/lib/supabase';
import { readJsonBody } from '@/lib/request-body';
import { z } from 'zod';
const save = z.object({accountName:z.string().trim().min(2).max(100).refine(v=>!/[\x00-\x1f\x7f]/.test(v)),upiId:z.string().max(128).regex(/^[A-Za-z0-9][A-Za-z0-9._-]{1,63}@invalid\.example$/)}).strict();
async function run(action:'read'|'save'|'remove', values?:{accountName:string;upiId:string}) {
  if (process.env.PRINTLY_ISOLATED_TEST !== '1') return jsonError(404,'unavailable','Payment details unavailable.');
  const session=await getSessionProfile();
  if(!session) return jsonError(401,'sign_in_required','Sign in to your affiliate account.');
  try {
    const { data,error }=await createAdminSupabase().rpc('program_affiliate_payment_self',{p_actor:session.user.id,p_action:action,p_name:values?.accountName ?? null,p_upi:values?.upiId ?? null});
    if(error?.message?.includes('AFFILIATE_NOT_FOUND')) return jsonError(403,'not_registered','Affiliate account required.');
    if(!error && (data===null || (typeof data?.account_name==='string' && typeof data?.upi_id==='string' && typeof data?.updated_at==='string'))) return jsonOk({details:data},{headers:{'Cache-Control':'private, no-store'}});
  } catch { /* No sensitive details in logs. */ }
  return jsonError(503,'unavailable','Could not update or load test payment details.');
}
export async function GET(){return run('read');}
export async function PUT(req:Request){
  if(process.env.PRINTLY_ISOLATED_TEST !== '1') return jsonError(404,'unavailable','Payment details unavailable.');
  const parsed=save.safeParse(await readJsonBody(req));
  if(!parsed.success) return jsonError(422,'validation','Use a name and a fictional UPI ID ending in @invalid.example.');
  return run('save',parsed.data);
}
export async function DELETE(){return run('remove');}
