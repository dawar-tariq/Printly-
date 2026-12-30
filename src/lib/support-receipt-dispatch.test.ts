import { describe, expect, it } from 'vitest';
import { dispatchSupportReceipts } from './support-receipt-dispatch';
const base = { projectUrl:'https://rahfmpsdbwbktlobntkm.supabase.co', serviceKey:'test-service', brevoKey:'test-key' };
const claim = { ticket_id:'c6ca5e67-0a1b-40ad-80ea-a91ac16c349a', claim_token:'a', email:'demo@example.test' };
function fake(status: number | 'network') {
  const calls: { url:string; body:any }[] = [];
  let claimed = false;
  const fetcher = async (input: RequestInfo | URL, init?: RequestInit) => {
    const url=String(input), body=JSON.parse(String(init?.body ?? '{}')); calls.push({url,body});
    if(url.endsWith('/claim_support_receipt')) { if(claimed)return Response.json(null); claimed=true;return Response.json(claim); }
    if(url.endsWith('/finish_support_receipt')) return Response.json(true);
    if(url==='https://api.brevo.com/v3/smtp/email') { if(status==='network')throw new Error('lost');return new Response('{}',{status}); }
    throw new Error('unexpected');
  };
  return {fetcher:fetcher as typeof fetch,calls};
}
describe('QA receipt worker',()=>{
  it.each([[201,'sent'],[429,'retry'],[400,'failed'],[500,'unknown'],['network','unknown']] as const)('records %s as %s',async(status,outcome)=>{
    const f=fake(status); await dispatchSupportReceipts({...base,fetcher:f.fetcher});
    expect(f.calls.find(c=>c.url.endsWith('/finish_support_receipt'))?.body.p_outcome).toBe(outcome);
    if(status===201) { const mail=f.calls.find(c=>c.url.includes('brevo.com'))!.body;expect(mail.to).toEqual([{email:claim.email}]);expect(mail.textContent).toContain(claim.ticket_id.toUpperCase());expect(mail.htmlContent).not.toContain('claim_token'); }
  });
  it('refuses production projects',async()=>{await expect(dispatchSupportReceipts({...base,projectUrl:'https://lgfqetnfazawglwllymb.supabase.co'})).rejects.toThrow();});
});
