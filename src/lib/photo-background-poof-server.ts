import 'server-only';
import sharp from 'sharp';
import { readBodyBytes } from '@/lib/request-body';
import { jsonError } from '@/lib/api';
export async function removePhotoBackground(req:Request,key:string){
 let image:Buffer;
 try {
  const bytes=await readBodyBytes(req,4*1024*1024);
  // Decode and re-encode instead of trusting client MIME or forwarding metadata.
  image=await sharp(bytes,{limitInputPixels:4_000_000,animated:false}).rotate().resize({width:1800,height:1800,fit:'inside',withoutEnlargement:true}).png().toBuffer();
 }catch{return jsonError(422,'invalid_image','Choose a valid photo smaller than 4 MB.');}
 try{
  const body=new FormData();body.set('file',new Blob([new Uint8Array(image)],{type:'image/png'}),'portrait.png');
  const result=await fetch('https://api.poof.bg/v1/remove',{method:'POST',headers:{'x-api-key':key},body,signal:AbortSignal.timeout(45000),redirect:'error'});
  if(!result.ok)return jsonError(result.status===429?429:503,'provider_unavailable','Background removal is busy or its monthly allowance is exhausted. Please try later or use manual editing.');
  const bytes=await readBodyBytes(new Request('https://internal.invalid',{method:'POST',body:result.body,duplex:'half'} as RequestInit),16*1024*1024);
  const png=await sharp(bytes,{limitInputPixels:4_000_000}).ensureAlpha().png().toBuffer();
  return new Response(new Uint8Array(png),{headers:{'Content-Type':'image/png','Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'}});
 }catch{return jsonError(503,'provider_unavailable','Background removal could not finish. Please retry later or use manual editing.');}
}
