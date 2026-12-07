'use client';
import { useEffect, useState } from 'react';
import { DocumentEditor } from '@/components/DocumentEditor';

/** Synthetic image only. No upload, customer records, account or payment needed. */
export default function CropDemo(){
 const [source,setSource]=useState(''),[open,setOpen]=useState(false),[result,setResult]=useState('');
 useEffect(()=>{setSource('/images/crop-test.png');},[]);
 useEffect(()=>()=>{if(result)URL.revokeObjectURL(result);},[result]);
 return <main className="mx-auto max-w-3xl space-y-5 p-6"><h1 className="text-2xl font-bold">Try direct photo cropping</h1><p>This sample stays in your browser. Open the editor, drag corners or drag inside the crop area, then save to inspect the output.</p>{source&&<><img src={source} alt="Synthetic orange grid with labelled squares" className="max-h-64 rounded-xl"/><button className="btn btn-primary px-5 py-3" onClick={()=>setOpen(true)}>Try crop editor</button></>}{open&&<DocumentEditor url={source} mime="image/png" name="Synthetic crop test.png" onClose={()=>setOpen(false)} onSave={async(blob)=>{setResult(URL.createObjectURL(blob));}}/>}{result&&<section className="space-y-3"><h2 className="font-bold">Saved cropped image</h2><img src={result} alt="Your saved crop" className="max-w-full rounded-xl border"/><a href={result} download="crop-test.png" className="underline">Download cropped image</a></section>}</main>;
}
