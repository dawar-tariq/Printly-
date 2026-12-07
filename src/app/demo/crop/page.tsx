'use client';
import { useEffect, useState } from 'react';
import { DocumentEditor } from '@/components/DocumentEditor';

/** Synthetic image only. No upload, customer records, account or payment needed. */
export default function CropDemo(){
 const [source,setSource]=useState(''),[open,setOpen]=useState(false),[result,setResult]=useState('');
 useEffect(()=>{const c=document.createElement('canvas');c.width=1000;c.height=750;const ctx=c.getContext('2d')!;ctx.fillStyle='#fff7ed';ctx.fillRect(0,0,1000,750);for(let y=0;y<3;y++)for(let x=0;x<4;x++){ctx.fillStyle=['#fed7aa','#fdba74','#fb923c','#f97316'][(x+y)%4];ctx.fillRect(x*250+8,y*250+8,234,234);ctx.fillStyle='#431407';ctx.font='bold 40px sans-serif';ctx.fillText(`${String.fromCharCode(65+y)}${x+1}`,x*250+85,y*250+140);}setSource(c.toDataURL('image/png'));},[]);
 useEffect(()=>()=>{if(result)URL.revokeObjectURL(result);},[result]);
 return <main className="mx-auto max-w-3xl space-y-5 p-6"><h1 className="text-2xl font-bold">Try direct photo cropping</h1><p>This sample stays in your browser. Open the editor, drag corners or drag inside the crop area, then save to inspect the output.</p>{source&&<><img src={source} alt="Synthetic orange grid with labelled squares" className="max-h-64 rounded-xl"/><button className="btn btn-primary px-5 py-3" onClick={()=>setOpen(true)}>Try crop editor</button></>}{open&&<DocumentEditor url={source} mime="image/png" name="Synthetic crop test.png" onClose={()=>setOpen(false)} onSave={async(blob)=>{setResult(URL.createObjectURL(blob));}}/>}{result&&<section className="space-y-3"><h2 className="font-bold">Saved cropped image</h2><img src={result} alt="Your saved crop" className="max-w-full rounded-xl border"/><a href={result} download="crop-test.png" className="underline">Download cropped image</a></section>}</main>;
}
