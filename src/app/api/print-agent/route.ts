import { createHash } from 'node:crypto';
import { z } from 'zod';
import { jsonError, jsonOk } from '@/lib/api';
import { createAdminSupabase } from '@/lib/supabase';
import { readJsonBody } from '@/lib/request-body';
import { testRazorpayConfig } from '@/lib/razorpay-test-client.mjs';

const input=z.discriminatedUnion('action',[
 z.object({action:z.literal('claim'),claim_id:z.string().uuid()}).strict(),
 z.object({action:z.literal('finish'),claim_id:z.string().uuid(),outcome:z.enum(['submitted','needs_review'])}).strict(),
]);
export async function POST(req:Request){
 if(!testRazorpayConfig(process.env))return jsonError(404,'unavailable','Test printing unavailable');
 const match=/^Bearer ([a-f0-9]{64})$/.exec(req.headers.get('authorization')??'');
 if(!match)return jsonError(401,'unauthorized','Device token required');
 const admin=createAdminSupabase();
 const {data:device,error}=await admin.from('qa_print_devices').select('id,shop_id').eq('token_hash',createHash('sha256').update(match[1]).digest('hex')).eq('revoked',false).maybeSingle();
 if(error||!device)return jsonError(401,'unauthorized','Invalid device');
 const parsed=input.safeParse(await readJsonBody(req));if(!parsed.success)return jsonError(422,'validation','Invalid job request');
 const b=parsed.data;
 const result=await admin.rpc('qa_print_device_action',{p_device_id:device.id,p_claim_id:b.claim_id,p_action:b.action,p_outcome:b.action==='finish'?b.outcome:null});
 if(result.error)return jsonError(503,'unavailable','Print queue unavailable');
 const job=result.data;
 if(!job || b.action==='finish' || job.state!=='claimed')return jsonOk({job:job?{id:job.id,state:job.state}:null},{headers:{'Cache-Control':'no-store'}});
 const {data:file}=await admin.from('order_files').select('storage_path,mime,size_bytes').eq('id',job.file_id).eq('order_id',job.order_id).eq('shop_id',device.shop_id).maybeSingle();
 if(!file || file.mime!=='application/pdf'||file.size_bytes>20*1024*1024)return jsonError(409,'file_unavailable','File requires review');
 const downloaded=await admin.storage.from('order-files').download(file.storage_path);
 if(downloaded.error||!downloaded.data||downloaded.data.size>20*1024*1024)return jsonError(503,'file_unavailable','File unavailable; keep claim for recovery');
 const bytes=Buffer.from(await downloaded.data.arrayBuffer());
 if(bytes.subarray(0,5).toString()!=='%PDF-')return jsonError(409,'file_unavailable','Unsupported file');
 // Download through this same authenticated response; no bearer token is sent
 // to storage and no customer document URL is exposed to another origin.
 return jsonOk({job:{version:1,id:job.id,shop_id:job.shop_id,claim_id:b.claim_id,state:job.state,file:job.id+'.pdf',sha256:createHash('sha256').update(bytes).digest('hex'),copies:job.copies,paper_size:job.paper_size,color:job.color,sides:job.sides},pdf_base64:bytes.toString('base64')},{headers:{'Cache-Control':'private, no-store'}});
}
