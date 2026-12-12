// @ts-expect-error Deno requires the explicit extension.
import { renderSupportReceipt } from './support-receipt-email.ts';

type Config = { projectUrl: string; serviceKey: string; brevoKey: string; fetcher?: typeof fetch };
type Claim = { ticket_id: string; claim_token: string; email: string };

/** Test project only. Never log messages, addresses, or provider responses. */
export async function dispatchSupportReceipts(config: Config, maxMessages = 10) {
  if (config.projectUrl !== 'https://rahfmpsdbwbktlobntkm.supabase.co' || !config.serviceKey || !config.brevoKey || !Number.isInteger(maxMessages) || maxMessages < 1 || maxMessages > 10) throw new Error('Invalid test worker configuration');
  const fetcher = config.fetcher ?? fetch;
  const rpc = async (name: string, body: object) => {
    const response = await fetcher(`${config.projectUrl}/rest/v1/rpc/${name}`, { method: 'POST', headers: { 'content-type': 'application/json', apikey: config.serviceKey, authorization: `Bearer ${config.serviceKey}` }, body: JSON.stringify(body), signal: AbortSignal.timeout(10000) });
    if (!response.ok) throw new Error('Support receipt queue unavailable');
    return response.json() as Promise<unknown>;
  };
  const totals = { claimed: 0, accepted: 0, retry: 0, failed: 0, unknown: 0 };
  for (let i = 0; i < maxMessages; i++) {
    const item = await rpc('claim_support_receipt', {}) as Claim | null;
    if (!item) break;
    totals.claimed++;
    let outcome: 'sent' | 'retry' | 'failed' | 'unknown' = 'unknown';
    let code = 'network_or_render_error';
    try {
      const mail = renderSupportReceipt(item.ticket_id);
      const response = await fetcher('https://api.brevo.com/v3/smtp/email', { method: 'POST', headers: { 'content-type': 'application/json', 'api-key': config.brevoKey }, signal: AbortSignal.timeout(15000), body: JSON.stringify({ sender: { name: 'Printly', email: 'app.printly@gmail.com' }, to: [{ email: item.email }], subject: mail.subject, htmlContent: mail.html, textContent: mail.text }) });
      code = `http_${response.status}`;
      outcome = response.ok ? 'sent' : response.status === 429 ? 'retry' : response.status >= 400 && response.status < 500 ? 'failed' : 'unknown';
    } catch { /* Ambiguous outcomes may already have been sent. */ }
    const done = await rpc('finish_support_receipt', { p_ticket: item.ticket_id, p_claim: item.claim_token, p_outcome: outcome, p_code: code });
    if (done !== true) throw new Error('Support receipt claim could not be finalized');
    if (outcome === 'sent') totals.accepted++; else totals[outcome]++;
  }
  return totals;
}
