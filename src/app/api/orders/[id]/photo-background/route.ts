import { requestHasDraftAccess } from '@/lib/draft-access';
import { enforcePublicRateLimit } from '@/lib/rate-limit';
import { createAdminSupabase } from '@/lib/supabase';
import { removePhotoBackground } from '@/lib/photo-background-poof-server';
import { jsonError } from '@/lib/api';

export const runtime = 'nodejs';
export async function POST(req: Request, {params}: {params: Promise<{id:string}>}) {
 const {id}=await params;
 if(!requestHasDraftAccess(req,id)) return jsonError(403,'draft_session','Please restart your order.');
 const limited=await enforcePublicRateLimit(req,'file_processing');if(limited)return limited;
 const key=process.env.POOF_API_KEY;
 if(!key)return jsonError(503,'unavailable','Online background removal is not configured yet. Please use manual editing.');
 const {data:order,error}=await createAdminSupabase().from('orders').select('status,payment_method').eq('id',id).maybeSingle();
 if(error||!order||order.status!=='draft'||order.payment_method)return jsonError(409,'order_locked','Please start an editable order first.');
 return removePhotoBackground(req,key);
}
