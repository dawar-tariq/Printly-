'use client';
import {useEffect,useState} from 'react';
import {ChevronDown} from 'lucide-react';
type Setup={configured:boolean;keySuffix?:string;webhookUrl?:string;checkoutEnabled:boolean};
export function RazorpayTestSettings({area}:{area:'shop'|'admin'}){
 const [open,setOpen]=useState(false),[setup,setSetup]=useState<Setup|null>(null);
 const [keyId,setId]=useState(''),[keySecret,setSecret]=useState(''),[webhookSecret,setWebhook]=useState('');
 const [message,setMessage]=useState(''),[loadError,setLoadError]=useState(''),[busy,setBusy]=useState(false),[checked,setChecked]=useState(false);
 const endpoint=`/api/${area}/razorpay-test-settings`;
 useEffect(()=>{
  if(process.env.NEXT_PUBLIC_MERCHANT_RAZORPAY_TEST_SETTINGS!=='1'||process.env.NEXT_PUBLIC_PRINTLY_ISOLATED_TEST!=='1')return;
  let active=true;
  fetch(endpoint,{cache:'no-store'}).then(async res=>{const data=await res.json();if(!res.ok)throw Error(data?.error?.message||'Could not load payment gateway settings.');if(active){setSetup(data);setLoadError('')}}).catch(e=>{if(active)setLoadError(e instanceof Error?e.message:'Could not load payment gateway settings.')});
  return()=>{active=false};
 },[endpoint]);
 if(process.env.NEXT_PUBLIC_MERCHANT_RAZORPAY_TEST_SETTINGS!=='1'||process.env.NEXT_PUBLIC_PRINTLY_ISOLATED_TEST!=='1')return null;
 const clearSecrets=()=>{setSecret('');setWebhook('')};
 const status=loadError?'Settings unavailable':!setup?'Loading settings…':!setup.configured?'Not configured':checked?'API credentials verified':'Credentials saved · API not checked';
 return <section className="card mt-5 overflow-hidden">
  <h2><button type="button" aria-expanded={open} aria-controls={`gateway-${area}`} onClick={()=>{if(open)clearSecrets();setOpen(!open)}} className="flex min-h-20 w-full items-center gap-3 p-5 text-left focus-visible:outline-2 focus-visible:outline-orange-600">
   <img src="/brand/third-party/razorpay.svg" alt="Razorpay" width={30} height={30} className="shrink-0"/>
   <span className="min-w-0 flex-1"><span className="block text-lg font-extrabold">Payment gateway</span><span className="block text-xs font-normal text-neutral-600">Razorpay · Test mode · {status}</span></span>
   <ChevronDown aria-hidden="true" size={20} className={`shrink-0 transition-transform ${open?'rotate-180':''}`}/>
  </button></h2>
  {open&&<div id={`gateway-${area}`} className="space-y-4 border-t border-neutral-100 p-5">
   <p className="text-sm text-neutral-600">{area==='admin'?'Printly’s subscription payments use the admin’s Razorpay account.':'Customer payments use your shop’s Razorpay account.'} This site accepts test keys only, never live keys.</p>
   {loadError&&<p role="alert" className="text-sm text-red-700">{loadError}</p>}
   {setup&&<div className="rounded-xl bg-orange-50 p-3 text-sm">
    <p className="font-bold">{setup.configured?`Test credentials saved · key ending ${setup.keySuffix}`:'No test credentials saved.'}</p>
    <p className="mt-1">{setup.checkoutEnabled?'Test checkout is enabled by the server.':'Merchant checkout is intentionally disabled on this test site. Saving valid keys will not enable payments yet. This is not an invalid-key error.'}</p>
    <p className="mt-1 text-xs">Saving keys, verifying API access, and configuring signed webhooks are separate steps. None of them alone proves a payment was received.</p>
    {setup.configured&&<button type="button" disabled={busy} className="btn btn-ghost mt-2 min-h-11 px-3" onClick={async()=>{setBusy(true);setMessage('');setChecked(false);try{const res=await fetch(endpoint,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'verify'}),cache:'no-store'});const data=await res.json();if(!res.ok)throw Error(data?.error?.message||'Could not check API credentials.');setChecked(true);setMessage('Razorpay accepted the saved test API credentials. Webhook delivery is not verified by this check.')}catch(e){setMessage(e instanceof Error?e.message:'Could not check API credentials.')}finally{setBusy(false)}}}>Check saved API credentials</button>}
   </div>}
   <form className="space-y-3" onSubmit={async e=>{
    e.preventDefault();if(busy)return;setBusy(true);setMessage('');
    try{const res=await fetch(endpoint,{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify({keyId:keyId.trim(),keySecret,webhookSecret})});const data=await res.json();if(!res.ok)throw Error(data?.error?.message||'Could not save test credentials.');setSetup(data);setId('');setChecked(false);setMessage('Test credentials saved securely. Next, check API access and configure the matching secret in Razorpay. Saving does not activate checkout.');}
    catch(e){setMessage(e instanceof Error?e.message:'Could not save test credentials. Try again.');}
    finally{clearSecrets();setBusy(false)}
   }}>
    <label className="block text-sm font-bold">Test Key ID<input required disabled={busy} pattern="rzp_test_[A-Za-z0-9]+" className="input mt-1 w-full" value={keyId} autoComplete="off" spellCheck={false} onChange={e=>setId(e.target.value)} placeholder="rzp_test_…"/></label>
    <label className="block text-sm font-bold">Test Key Secret<input required disabled={busy} minLength={8} maxLength={256} type="password" autoComplete="new-password" className="input mt-1 w-full" value={keySecret} onChange={e=>setSecret(e.target.value)}/></label>
    <label className="block text-sm font-bold">Webhook signing secret<input required disabled={busy} aria-describedby={`webhook-help-${area}`} minLength={16} maxLength={256} type="password" autoComplete="new-password" className="input mt-1 w-full" value={webhookSecret} onChange={e=>setWebhook(e.target.value)}/></label>
    <p id={`webhook-help-${area}`} className="text-xs leading-relaxed text-neutral-600">Not your API Key Secret. Choose a separate random secret of at least 16 characters, and enter exactly the same value in Razorpay’s test webhook configuration. A value entered only here cannot verify incoming notifications.</p>
    <button disabled={busy} className="btn btn-primary min-h-12 w-full">{busy?'Working…':setup?.configured?'Replace test credentials':'Save test credentials'}</button>
   </form>
   <div className="rounded-xl border border-neutral-200 p-3 text-sm">
    <h3 className="font-bold">Set up the signed webhook</h3>
    <ol className="mt-2 list-decimal space-y-2 pl-5 text-neutral-600">
     <li>In Razorpay, select Test mode. Open Account &amp; Settings → Webhooks and add a webhook.</li>
     <li>Use the URL shown below after saving. Enter the same signing secret you saved in Printly.</li>
     <li>Subscribe to <code>payment.captured</code> and <code>order.paid</code>. Keep automatic payment capture enabled.</li>
    </ol>
    {setup?.webhookUrl?<code className="mt-3 block break-all rounded-lg bg-neutral-50 p-3 text-xs">{setup.webhookUrl}</code>:<p className="mt-3 text-xs">Save your test credentials first to get your account-specific webhook URL.</p>}
    <p className="mt-2 text-xs text-neutral-500">Webhook verification is not checked by the API access button. Keep older webhook URLs for pending payments when rotating credentials. Auto-print also requires an online authorized printer.</p>
   </div>
   {message&&<p role="status" className="text-sm font-semibold text-orange-900">{message}</p>}
   <p className="text-xs text-neutral-500">Secrets are never shown again or saved in browser storage. Closing this section clears any unsaved secrets. Do not share them in chat.</p>
  </div>}
 </section>;
}
