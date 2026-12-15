// Pure reconciliation helpers. They do not write to the ledger, expose a raw message, or call a URL in email.
export const WINDOW = 30 * 60_000;
const clean = (s) =>
  String(s ?? '')
    .trim()
    .toLowerCase();
const unique = (arr) => [...new Set(arr)];
const address = /^[a-z0-9][a-z0-9._+-]{0,62}@[a-z0-9][a-z0-9.-]{0,125}\.[a-z]{2,24}$/;
export function bankSenders(text) {
  // Set explicitly by the operator from independently verified bank notification addresses.
  const list = unique(
    String(text || '')
      .split(',')
      .map(clean)
      .filter(Boolean),
  );
  return list.length <= 40 &&
    list.every(
      (s) =>
        address.test(s) &&
        !s.includes('..') &&
        !/@(?:gmail|googlemail|hotmail|outlook|yahoo|icloud|protonmail)\.com$/.test(s),
    )
    ? list
    : [];
}
function envelope(headers, key) {
  return headers
    .filter((h) => clean(h?.name) === key)
    .map((h) =>
      String(h.value || '')
        .replace(/[\r\n]+\s*/g, ' ')
        .trim()
        .toLowerCase(),
    );
}
function authPass(headers, sender, mailbox) {
  const from = envelope(headers, 'from');
  if (from.length !== 1 || from[0].length > 350) return false;
  const senderField = from[0].match(/^(?:[^<>@,]*<([^<>@\s]+@[^<>@\s]+)>|([^<>\s]+))$/);
  if (!senderField || (senderField[1] || senderField[2]) !== sender) return false;
  const delivered = envelope(headers, 'delivered-to');
  if (delivered.length !== 1 || delivered[0] !== clean(mailbox)) return false;
  if (headers.some((h) => /^(?:resent-|x-forwarded-|list-id|return-receipt-to)/.test(clean(h.name))))
    return false;
  const subject = envelope(headers, 'subject');
  if (subject.length > 1 || /^(?:fwd?|re)\s*:/i.test(subject[0] || '')) return false;
  // Require one Authentication-Results, on a direct Gmail delivery. No trusting an arbitrary From or ARC header.
  const results = envelope(headers, 'authentication-results');
  if (results.length !== 1) return false;
  const result = results[0];
  if (result.length > 4096 || !/^mx\.google\.com\s*;/.test(result)) return false;
  const domain = sender.split('@')[1];
  const clauses = result
    .split(';')
    .slice(1)
    .map((s) => s.replace(/\([^()]{0,500}\)/g, ' ').trim());
  const aligned = clauses.some(
    (s) => /^dmarc=pass\b/.test(s) && /\bheader\.from=([^\s;]+)/.exec(s)?.[1] === domain,
  );
  const signed = clauses.some(
    (s) =>
      /^dkim=pass\b/.test(s) &&
      [...s.matchAll(/\bheader\.(?:d|i)=([^\s;]+)/g)].some((m) => m[1].split('@').pop() === domain),
  );
  return aligned && signed;
}
function messageText(payload) {
  const candidates = [];
  function walk(part, depth) {
    if (!part || depth > 3 || part.filename || part.body?.attachmentId || candidates.length >= 8) return;
    if (envelope(part.headers || [], 'content-disposition').some((v) => v.startsWith('attachment'))) return;
    const type = clean(part.mimeType).split(';')[0];
    if (type === 'text/plain' || type === 'text/html') {
      const data = part.body?.data;
      if (typeof data === 'string' && data.length > 0 && data.length <= 130000)
        candidates.push({ data, plain: type === 'text/plain' });
    } else if (type.startsWith('multipart/') && Array.isArray(part.parts)) {
      for (const p of part.parts.slice(0, 10)) walk(p, depth + 1);
    }
  }
  walk(payload, 0);
  const chosen = candidates.find((c) => c.plain) || candidates[0];
  if (!chosen) return '';
  let text = Buffer.from(chosen.data, 'base64url').toString('utf8');
  if (!chosen.plain) {
    // Text extraction only. Do not render HTML, follow links, load resources, use JS or open attachments.
    text = text
      .replace(/<(script|style|head)\b[^>]*>[\s\S]*?<\/\1\s*>/gi, ' ')
      .replace(/<[^>]{0,4096}>/g, ' ')
      .replace(/&(?:nbsp|#160);/gi, ' ')
      .replace(/&#(?:8377|x20b9);/gi, '₹');
  }
  return text
    .replace(/[\u200b-\u200f\u202a-\u202e\u2066-\u2069]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}
const rejected =
  /\b(?:otp|one[ -]?time|verification\s+code|m?pin|password|pending|failed|declined|unsuccessful|revers\w*|refund\w*|debit(?:ed)?|sent|cashback|collect|request(?:ed)?|scheduled|reward|mandate|chargeback|forwarded|reminder|credit\s+card|will\s+be|not\s+(?:been\s+)?(?:credited|received)|not\s+successful|cancell?ed|overdue|due\s+date|dispute|on\s+hold|unsent|rejected)\b/i;
const denomination = /(?:₹|\binr|\brs\.?)(?:\s*)(\d[\d,]{0,14}(?:\.\d{1,2})?)(?![\d,]|\.\d)/gi;
const refPattern =
  /\b(?:utr|rrn|upi\s*(?:ref(?:erence)?|txn|transaction|rrn))\s*(?:no\.?|number|id)?[\s.#:-]*(\d{12})\b/gi;
// Require the *receiving* VPA, not a payer or a VPA hidden in a note. A labelled, masked receiving
// bank account may be used as a weaker fallback when the merchant explicitly configures its last four.
function destination(text, upi, suffix) {
  const vpas = unique(
    [
      ...text.matchAll(
        /\b(?:payee|receiver|beneficiary|credited\s+to(?:\s+your)?|received\s+(?:at|in|on)(?:\s+your)?|to\s+(?:your\s+)?(?:upi\s*id|vpa))\s*(?:(?:upi\s*(?:id)?|vpa|address)\s*)?[:=-]?\s*([\w.-]+@[\w.-]+[a-z0-9])\b/gi,
      ),
    ].map((m) => clean(m[1])),
  );
  const targets = unique(
    [
      ...text.matchAll(
        /\b(?:your|credited\s+(?:to|in)(?:\s+your)?|received\s+in(?:\s+your)?|beneficiary)\s+(?:bank\s+)?(?:a\/?c|account)\b\s*(?:no\.?|number)?\s*[:#-]?\s*(?:[x*•]{2,16}\s*|ending\s+(?:in\s+)?)(\d{4})\b/gi,
      ),
    ].map((m) => m[1]),
  );
  if (targets.length > 1 || (targets.length && suffix && targets[0] !== suffix)) return null;
  if (vpas.length) return vpas.length === 1 && vpas[0] === clean(upi) ? 'upi' : null;
  // Never fall back to the account mask when an explicit destination was present but unsupported.
  if (/\b(?:beneficiary|payee|receiver|to)\s+(?:upi\s*id|vpa)\b/i.test(text)) return null;
  return /^\d{4}$/.test(suffix || '') && targets.length === 1 && targets[0] === suffix ? 'suffix' : null;
}
export function parseBankCredit(message, config, now = Date.now()) {
  try {
    const when = Number(message.internalDate);
    if (!Number.isSafeInteger(when) || when < now - WINDOW || when > now + 30000) return null;
    const labels = message.labelIds || [];
    if (!labels.includes('INBOX') || labels.some((l) => ['SENT', 'SPAM', 'TRASH', 'DRAFT'].includes(l)))
      return null;
    const headers = message.payload?.headers || [];
    const sender = clean(config.sender);
    if (!bankSenders(sender).includes(sender) || !authPass(headers, sender, config.mailbox)) return null;
    const fullText = messageText(message.payload);
    // Do not take evidence from free-form payer-supplied notes or quoted replies.
    const text = fullText.split(
      /\b(?:remarks?|narration|note|message\s+from\s+payer)\s*[:=]|-----original message/i,
      1,
    )[0];
    const title = envelope(headers, 'subject')[0] || '';
    if (
      !text ||
      fullText.length > 6500 ||
      rejected.test(title + ' ' + fullText) ||
      !/(?:\bupi\b|\bupi[-_])/i.test(text) ||
      !/\b(?:credited|received)\b/i.test(text)
    )
      return null;
    const target = destination(text, config.upi, config.last4);
    if (!target) return null;
    // Remove only clearly labelled balance fields, never round fractional paise.
    const transaction = text.replace(
      /\b(?:available\s+|avl\.?\s+|closing\s+)?bal(?:ance)?\b\s*(?:is\s*)?[:.-]?\s*(?:₹|inr|rs\.?)\s*[0-9,.]+/gi,
      ' ',
    );
    const amounts = [...transaction.matchAll(denomination)];
    if (amounts.length !== 1) return null;
    const value = amounts[0][1];
    if (!/^(?:\d+|\d{1,3}(?:,\d{3})+|\d{1,2}(?:,\d{2})+,\d{3})(?:\.\d{1,2})?$/.test(value)) return null;
    const [whole, fraction = ''] = value.replaceAll(',', '').split('.');
    const amount = Number(whole) * 100 + Number(fraction.padEnd(2, '0'));
    if (!Number.isSafeInteger(amount) || amount < 1 || amount > 100000000) return null;
    const refs = unique([...text.matchAll(refPattern)].map((m) => m[1]));
    if (refs.length > 1) return null;
    return { when, amount, ref: refs[0] || '', target };
  } catch {
    return null;
  }
}
const reference = (r) =>
  String(r.reference || '')
    .replace(/[\s-]/g, '')
    .toUpperCase();
export function eligible(rows, upi, now) {
  return rows.filter(
    (r) =>
      (!r.state || r.state === 'submitted') &&
      !r.reviewOnly &&
      clean(r.upi) === clean(upi) &&
      Number.isSafeInteger(r.amount) &&
      r.amount > 0 &&
      Number.isSafeInteger(r.created) &&
      Number.isSafeInteger(r.reported) &&
      r.created <= r.reported + 30000 &&
      r.reported >= now - WINDOW &&
      r.reported <= now + 30000,
  );
}
// An evidence tag, NEVER a decision or a transaction status. Even an exact email may be fraudulent or reversed.
export function compareCredits(rows, credits) {
  const hints = {};
  for (const r of rows) {
    const ref = reference(r);
    const nearby = credits.filter(
      (c) =>
        c.when >= Math.max(r.created - 30000, r.reported - 20 * 60000) && c.when <= r.reported + 10 * 60000,
    );
    const sameRef = ref ? nearby.filter((c) => c.ref === ref) : [];
    const priced = nearby.filter((c) => c.amount === r.amount);
    if (!sameRef.length && !priced.length) continue;
    if ((ref && rows.filter((x) => reference(x) === ref).length > 1) || sameRef.length > 1)
      hints[r.id] = 'ambiguous';
    else if (sameRef.length) {
      const c = sameRef[0];
      hints[r.id] = c.amount !== r.amount ? 'conflict' : c.target === 'upi' ? 'matched' : 'account';
    } else if (priced.length) {
      if (priced.length > 1 || rows.filter((x) => x.amount === r.amount).length > 1)
        hints[r.id] = 'ambiguous';
      else hints[r.id] = ref && priced[0].ref ? 'conflict' : 'incomplete';
    }
  }
  return hints;
}
// Synthetic fixtures use the identical parser. No external requests, mailbox connection or genuine receipt.
export function demoCredit(row, config) {
  const hdr = (name, value) => ({ name, value });
  const text = `UPI payment received: INR ${(row.amount / 100).toFixed(2)}. Payee VPA: ${config.upi}. UPI Ref: ${row.reference}.`;
  return {
    internalDate: String(row.reported),
    labelIds: ['INBOX'],
    payload: {
      mimeType: 'text/plain',
      headers: [
        hdr('From', `Test Bank <${config.sender}>`),
        hdr('Delivered-To', config.mailbox),
        hdr('Subject', 'UPI credit alert'),
        hdr(
          'Authentication-Results',
          'mx.google.com; dkim=pass header.i=@bank.example; dmarc=pass header.from=bank.example',
        ),
      ],
      body: { data: Buffer.from(text).toString('base64url') },
    },
  };
}
