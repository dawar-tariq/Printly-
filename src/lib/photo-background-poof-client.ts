"use client";
/** The server holds the provider credential. This uploads only after explicit consent. */
export async function poofPortraitMask(image:HTMLCanvasElement,orderId:string){
 const blob=await new Promise<Blob>((resolve,reject)=>image.toBlob(b=>b?resolve(b):reject(Error('Could not prepare photo')),'image/png'));
 const res=await fetch(`/api/orders/${encodeURIComponent(orderId)}/photo-background`,{method:'POST',headers:{'Content-Type':'image/png'},body:blob});
 if(!res.ok){const data=await res.json().catch(()=>({}));throw Error(data?.error?.message??'Background removal unavailable');}
 const bitmap=await createImageBitmap(await res.blob());
 try{
 const mask=document.createElement('canvas');mask.width=image.width;mask.height=image.height;
 const ctx=mask.getContext('2d')!;ctx.drawImage(bitmap,0,0,mask.width,mask.height);
 const pixels=ctx.getImageData(0,0,mask.width,mask.height);for(let i=0;i<pixels.data.length;i+=4)pixels.data[i]=pixels.data[i+1]=pixels.data[i+2]=255;
 ctx.putImageData(pixels,0,0);return mask;
 }finally{bitmap.close();}
}
