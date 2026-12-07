import { NextResponse } from 'next/server';
import { requestHasDraftAccess } from '@/lib/draft-access';
import { createAdminSupabase } from '@/lib/supabase';
import { jsonError } from '@/lib/api';
import { enforceTrackingRateLimit } from '@/lib/rate-limit';

/** Tracking URLs alone must never reveal uploaded documents. Only the original
 * browser's scoped, signed HttpOnly order capability may request this image. */
export async function GET(req:Request,{params}:{params:Promise<{id:string}>}){
 const {id}=await params;
 if(!requestHasDraftAccess(req,id))return jsonError(403,'forbidden','Image unavailable');
 const limited=await enforceTrackingRateLimit(req,id);if(limited)return limited;
 const admin=createAdminSupabase();
 const {data:order}=await admin.from('orders').select('shop_id,status,payment_status').eq('id',id).maybeSingle();
 if(!order||!['queued','printing'].includes(order.status)||order.payment_status!=='confirmed')return jsonError(404,'unavailable','Image unavailable');
 const {data:files,error}=await admin.from('order_files').select('storage_path,mime').eq('order_id',id).eq('shop_id',order.shop_id).limit(2);
 if(error||files?.length!==1||!['image/jpeg','image/png'].includes(files[0].mime))return jsonError(404,'unavailable','Image unavailable');
 const signed=await admin.storage.from('order-files').createSignedUrl(files[0].storage_path,30);
 if(signed.error||!signed.data)return jsonError(503,'unavailable','Image unavailable');
 const response=NextResponse.redirect(signed.data.signedUrl,302);
 response.headers.set('Cache-Control','private, no-store');response.headers.set('Referrer-Policy','no-referrer');response.headers.set('X-Content-Type-Options','nosniff');
 return response;
}
