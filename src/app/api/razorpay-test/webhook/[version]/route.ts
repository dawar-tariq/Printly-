import {jsonError} from '@/lib/api';
import {createAdminSupabase} from '@/lib/supabase';
import {merchantTestCheckoutEnabled} from '@/lib/razorpay-merchant/checkout';
import {receiveWebhook} from '@/lib/razorpay-merchant/webhook';
export const runtime='nodejs';
export const maxDuration=60;
export async function POST(req:Request,{params}:{params:Promise<{version:string}>}){
 if(!merchantTestCheckoutEnabled())return jsonError(404,'unavailable','Unavailable.');
 try{return await receiveWebhook(req,(await params).version,createAdminSupabase())}catch{return jsonError(503,'pending','Retry webhook delivery.');}
}
