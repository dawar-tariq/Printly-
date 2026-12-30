import { isCustomPhoto } from '@/lib/photo-packs';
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
 const {data:files,error}=await admin.from('order_files').select('id,storage_path,mime,original_name').eq('order_id',id).eq('shop_id',order.shop_id).limit(11);
 if(error||!files?.length||files.length>10||files.some(f=>!['image/jpeg','image/png'].includes(f.mime)))return jsonError(404,'unavailable','Image unavailable');
 if(files.length>1){
   const {data:items,error:itemError}=await admin.from('order_items').select('file_id,option').eq('order_id',id).limit(11);
   if(itemError||items?.length!==files.length||items.some(i=>!isCustomPhoto(i.option))||files.some(f=>!f.id||!items.some(i=>i.file_id===f.id)))return jsonError(404,'unavailable','Image unavailable');
 }
 const preview=files.find(f=>/-sheet-1-300dpi\.png$/.test(f.original_name??''))??files[0];
 const signed=await admin.storage.from('order-files').createSignedUrl(preview.storage_path,30);
 if(signed.error||!signed.data)return jsonError(503,'unavailable','Image unavailable');
 const response=NextResponse.redirect(signed.data.signedUrl,302);
 response.headers.set('Cache-Control','private, no-store');response.headers.set('Referrer-Policy','no-referrer');response.headers.set('X-Content-Type-Options','nosniff');
 return response;
}
