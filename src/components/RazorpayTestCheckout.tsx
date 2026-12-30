'use client';
import { useEffect, useState } from 'react';

type Payment={razorpay_payment_id:string;razorpay_order_id:string;razorpay_signature:string};
type CheckoutOptions={key:string;amount:number;currency:string;order_id:string;name:string;description:string;handler:(payment:Payment)=>void;modal:{ondismiss:()=>void};theme:{color:string}};
declare global { interface Window { Razorpay?: new (options:CheckoutOptions)=>{open:()=>void} } }
const scriptUrl='https://checkout.razorpay.com/v1/checkout.js';
function loadCheckout(){return new Promise<void>((resolve,reject)=>{if(window.Razorpay)return resolve();const script=document.createElement('script');script.src=scriptUrl;script.async=true;script.onload=()=>window.Razorpay?resolve():reject(new Error('Checkout unavailable'));script.onerror=()=>reject(new Error('Checkout unavailable'));document.head.appendChild(script);});}

export function RazorpayTestCheckout({purchaseId,shopId,onVerified}:{purchaseId:string;shopId:string;onVerified:()=>void}){
 const storageKey=`printly-test-razorpay:${shopId}:${purchaseId}`;
 const [busy,setBusy]=useState(false);const [message,setMessage]=useState('');
 const [pending,setPending]=useState(()=>{try{return !!localStorage.getItem(storageKey)}catch{return false}});
 const post=async(body:object)=>{const response=await fetch(`/api/shop/subscription/razorpay-test?shop_id=${encodeURIComponent(shopId)}`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body),cache:'no-store'});const data=await response.json().catch(()=>({}));if(!response.ok)throw new Error(data?.error?.message||'Test checkout is unavailable.');return data;};
 const verify=async(payment:Payment)=>{setBusy(true);setMessage('Checking captured test payment…');try{await post({action:'verify',purchase_id:purchaseId,payment_id:payment.razorpay_payment_id,signature:payment.razorpay_signature});localStorage.removeItem(storageKey);setPending(false);setMessage('Test payment verified. Subscription activated.');onVerified();}catch(err){setPending(true);setMessage(err instanceof Error?err.message:'Could not verify payment. Do not pay again.');}finally{setBusy(false)}};
 const recover=async()=>{setBusy(true);try{const result=await post({action:'recover',purchase_id:purchaseId});if(result.ok){try{localStorage.removeItem(storageKey)}catch{} setPending(false);setMessage('Test payment verified. Subscription activated.');onVerified();}else {setPending(true);setMessage('No captured test payment yet. Check again shortly; do not pay again.');}}catch{setPending(true);setMessage('Payment status is not available yet. Check again shortly; do not pay again.');}finally{setBusy(false)}};
 useEffect(()=>{let active=true; const check=async()=>{try{const result=await post({action:'recover',purchase_id:purchaseId});if(active&&result.ok){try{localStorage.removeItem(storageKey)}catch{}onVerified();}}catch{}};void check();const timer=setInterval(check,15000);return()=>{active=false;clearInterval(timer)}},[purchaseId,shopId]);
 const start=async()=>{if(busy||pending)return;setBusy(true);setMessage('');try{
  // Verify storage availability before allowing a payment; save the callback so
  // verification can be retried after a network failure or page refresh.
  localStorage.setItem(storageKey+':probe','1');localStorage.removeItem(storageKey+':probe');
  await loadCheckout();let order;try{order=await post({action:'order',purchase_id:purchaseId})}catch(err){setPending(true);throw err;}
  if(!/^rzp_test_[A-Za-z0-9]+$/.test(order.key_id)||!/^order_[A-Za-z0-9]+$/.test(order.order_id)||!Number.isSafeInteger(order.amount_paise)||order.amount_paise<=0||order.currency!=='INR'||!window.Razorpay)throw new Error('Could not confirm test order.');
  const checkout=new window.Razorpay({key:order.key_id,amount:order.amount_paise,currency:'INR',order_id:order.order_id,name:'Printly',description:'TEST subscription payment — no real money',theme:{color:'#e94f0d'},modal:{ondismiss:()=>{setPending(true);void recover()}},handler:(payment)=>{if(payment.razorpay_order_id!==order.order_id){setBusy(false);setMessage('Payment requires review. Do not pay again.');return;}try{localStorage.setItem(storageKey,JSON.stringify(payment));setPending(true);}catch{setBusy(false);setMessage('Payment needs review because this browser could not save it. Do not pay again; contact support.');return;}void verify(payment);}});checkout.open();
 }catch(err){setBusy(false);setMessage(err instanceof Error?err.message:'Could not start test checkout.');}};
 return <div className="rounded-xl border border-orange-200 bg-white p-4 text-sm"><p className="font-bold text-orange-900">Razorpay test mode</p><p className="mt-2 text-neutral-600">Use Razorpay test payment methods only. Never enter real payment details. Successful captured test payments activate this test subscription.</p>{message&&<p role="status" className="mt-3 font-semibold text-orange-900">{message}</p>}<button className="btn btn-primary mt-4 min-h-11 px-4" disabled={busy} onClick={pending?()=>void recover():()=>void start()}>{busy?'Processing…':pending?'Check payment status':'Open test checkout'}</button></div>;
}
