// Server only. This module cannot confirm a payment: its storage interface accepts only the mailbox vault.
import {
  createHash,
  createHmac,
  createCipheriv,
  createDecipheriv,
  randomBytes,
  randomUUID,
} from 'node:crypto';
import { bankSenders, parseBankCredit, compareCredits, eligible, demoCredit } from './credit-email.mjs';
export const callbackPath = '/api/inksett/gmail/callback';
const SCOPE = 'https://www.googleapis.com/auth/gmail.readonly';
const API = 'https://gmail.googleapis.com/gmail/v1/users/me/';
const tokenUrl = 'https://oauth2.googleapis.com/token';
const auth = 'https://accounts.google.com/o/oauth2/v2/auth';
const revoke = 'https://oauth2.googleapis.com/revoke';
const rnd = () => randomBytes(32).toString('base64url');
const sha = (s) => createHash('sha256').update(s).digest('base64url');
const keyFor = (key, use) =>
  createHmac('sha256', key)
    .update('inksett-gmail/1:' + use)
    .digest();
const vpa = (s) =>
  String(s || '')
    .trim()
    .toLowerCase();
const allowedVPA = (s) => /^[\w.-]{2,90}@[a-z][\w.-]{1,35}$/i.test(vpa(s));
const mailboxMask = (s) => s.slice(0, 1) + '•••@' + s.split('@').pop();
const signature = (r) =>
  sha(JSON.stringify([r.id, r.created, r.reported, r.amount, r.reference || '', r.upi]));
function problem(message, status = 400) {
  return Object.assign(new Error(message), { status, expose: true });
}
const retry = () => problem('Mailbox changed. Refresh this desk and try again.', 409);
const disconnected = () => problem('Sign-in expired or was cancelled. Restart from the original desk.', 403);
const setup = () =>
  problem('Gmail is not configured for this recipient. Manual review is still available.', 503);
const tooMany = () => problem('Too many potential alerts. Review the original bank history.', 409);
class GrantError extends Error {}
function safeOrigin(origin) {
  try {
    const u = new URL(origin);
    return (
      u.origin === origin &&
      (u.protocol === 'https:' || (u.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(u.hostname)))
    );
  } catch {
    return false;
  }
}
function seal(key, purpose, value) {
  const iv = randomBytes(12),
    cipher = createCipheriv('aes-256-gcm', key, iv);
  cipher.setAAD(Buffer.from(purpose));
  const bytes = Buffer.concat([cipher.update(JSON.stringify(value), 'utf8'), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), bytes]).toString('base64url');
}
function unseal(key, purpose, box) {
  if (!key || typeof box !== 'string' || box.length < 39 || box.length > 64000 || !/^[\w-]+$/.test(box))
    throw disconnected();
  const b = Buffer.from(box, 'base64url');
  const decipher = createDecipheriv('aes-256-gcm', key, b.subarray(0, 12));
  decipher.setAAD(Buffer.from(purpose));
  decipher.setAuthTag(b.subarray(12, 28));
  return JSON.parse(Buffer.concat([decipher.update(b.subarray(28)), decipher.final()]).toString('utf8'));
}
function cookieName(state) {
  return 'inksett_m_' + sha(state).slice(0, 16);
}
function browserCookie(origin, state, value) {
  return `${cookieName(state)}=${value}; Path=${callbackPath}; HttpOnly; SameSite=Lax; Max-Age=${value ? 600 : 0}${origin.startsWith('https://') ? '; Secure' : ''}`;
}
function extractCookie(raw, state) {
  const prefix = cookieName(state) + '=';
  return String(raw || '')
    .split(';')
    .map((v) => v.trim())
    .find((v) => v.startsWith(prefix))
    ?.slice(prefix.length);
}
// Never allow a URL from an alert, user input or a redirect as a fetch destination.
async function request(fetcher, url, signal, { access = '', params = null, limit = 384000 } = {}) {
  const reply = await fetcher(url, {
    method: params ? 'POST' : 'GET',
    redirect: 'error',
    cache: 'no-store',
    signal,
    headers: params
      ? { 'content-type': 'application/x-www-form-urlencoded' }
      : { Authorization: 'Bearer ' + access },
    ...(params ? { body: new URLSearchParams(params).toString() } : {}),
  });
  if (reply.status === 401) {
    await reply.body?.cancel();
    throw new GrantError();
  }
  if (!reply.body) throw Error('missing response');
  const reader = reply.body.getReader(),
    chunks = [];
  let bytes = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    bytes += value.byteLength;
    if (bytes > limit) {
      await reader.cancel();
      throw Error('limited');
    }
    chunks.push(value);
  }
  const body = JSON.parse(Buffer.concat(chunks).toString('utf8'));
  if (body?.error === 'invalid_grant') throw new GrantError();
  if (!reply.ok) throw Error('gmail unavailable');
  return body;
}
function assertToken(t, first) {
  if (
    !t ||
    typeof t.access_token !== 'string' ||
    !t.access_token ||
    t.access_token.length > 8192 ||
    (first && (!t.refresh_token || t.scope !== SCOPE)) ||
    (t.scope && t.scope !== SCOPE) ||
    (t.refresh_token && (typeof t.refresh_token !== 'string' || t.refresh_token.length > 8192))
  )
    throw new GrantError();
}
async function listCredits(fetcher, client, link, upi, time) {
  const signal = AbortSignal.timeout(6600);
  const token = await request(fetcher, tokenUrl, signal, {
    params: { ...client, grant_type: 'refresh_token', refresh_token: link.refresh },
    limit: 32000,
  });
  assertToken(token, false);
  const options = { access: token.access_token };
  // A fixed rolling window, fixed sender, inbox only, UPI only. No buyer data or UTR goes in this query.
  const query = new URLSearchParams({
    labelIds: 'INBOX',
    includeSpamTrash: 'false',
    maxResults: '8',
    fields: 'messages(id),nextPageToken',
    q: `from:${link.sender} after:${Math.floor((time - 1800000) / 1000)} UPI -has:attachment`,
  });
  const result = await request(fetcher, API + 'messages?' + query, signal, options);
  if (result.nextPageToken || (result.messages || []).length > 8) throw tooMany();
  const ids = [...new Set((result.messages || []).map((m) => m.id))];
  if (!ids.every((id) => typeof id === 'string' && /^[A-Za-z0-9_-]{1,128}$/.test(id)))
    throw Error('bad message');
  const leaf = 'mimeType,filename,headers,body(data,attachmentId)';
  const fields = `id,labelIds,internalDate,payload(${leaf},parts(${leaf},parts(${leaf},parts(${leaf}))))`;
  const filter = new URLSearchParams({ format: 'full', fields });
  const credits = await Promise.all(
    ids.map(async (id) => {
      const msg = await request(fetcher, API + 'messages/' + id + '?' + filter, signal, options);
      return msg.id === id ? parseBankCredit(msg, { ...link, upi }, time) : null;
    }),
  );
  return { credits: credits.filter(Boolean), refresh: token.refresh_token || link.refresh };
}
/** @param {{origin:string, demo?:boolean, env?:Record<string,string|undefined>, store:any, fetcher?:typeof fetch, now?:()=>number}} options */
export function makeMailbox({
  origin,
  demo = false,
  env = {},
  store,
  fetcher = globalThis.fetch,
  now = Date.now,
}) {
  const raw = env.INKSETT_GMAIL_KEY || '';
  // Demo has a separate, non-secret test namespace and never uses supplied Google settings or network.
  const key = demo
    ? keyFor('test-fixtures-only', 'non-payable-demo')
    : /^[a-f\d]{64}$/i.test(raw)
      ? Buffer.from(raw, 'hex')
      : null;
  const client = {
    client_id: env.INKSETT_GMAIL_CLIENT_ID || '',
    client_secret: env.INKSETT_GMAIL_CLIENT_SECRET || '',
  };
  const senders = demo ? ['credits@bank.example'] : bankSenders(env.INKSETT_GMAIL_SENDERS);
  const configured = Boolean(
    demo ||
      (env.INKSETT_GMAIL_ENABLED === '1' &&
        safeOrigin(origin) &&
        senders.length &&
        key &&
        /^[\w-]+\.apps\.googleusercontent\.com$/.test(client.client_id) &&
        client.client_secret),
  );
  const callback = origin + callbackPath;
  const binding = (s) => JSON.stringify(['gmail-v1', demo ? 'demo' : origin, s.id, s.actor, vpa(s.upi)]);
  const can = (s) => configured && s?.id && s.actor && allowedVPA(s.upi);
  const save = async (s, old, value) => {
    const version = randomUUID();
    const packed = {
      version,
      sealed: seal(key, binding(s) + version, value),
      mailbox_tag: value.mailbox
        ? createHmac('sha256', keyFor(key, 'mailbox')).update(value.mailbox.toLowerCase()).digest('hex')
        : null,
    };
    if (!(await store.put(s, old?.version ?? null, packed))) throw retry();
    return packed;
  };
  const read = async (s) => {
    const row = await store.get(s);
    if (!row) return { row: null, link: null };
    try {
      return { row, link: unseal(key, binding(s) + row.version, row.sealed) };
    } catch {
      return { row, link: null };
    }
  };
  async function begin(s, body) {
    if (!can(s)) throw setup();
    if (body.consent !== true) throw problem('Review the privacy notice before connecting.', 422);
    const sender = String(body.sender || '')
      .trim()
      .toLowerCase();
    const last4 = body.last4 ?? '';
    if (!senders.includes(sender) || typeof last4 !== 'string' || (last4 !== '' && !/^\d{4}$/.test(last4)))
      throw problem('Choose an approved bank sender and enter at most the last four digits.', 422);
    const { row, link } = await read(s);
    if (row && (!link || link.mailbox))
      throw problem('Disconnect the existing inbox before linking another.', 409);
    if (demo) {
      await save(s, row, {
        mailbox: `demo${sha(s.id).slice(0, 10)}@inbox.example`,
        sender,
        at: now(),
        last4: '',
      });
      return { ok: true };
    }
    const state = rnd(),
      verifier = rnd(),
      expires = now() + 600000;
    await save(s, row, { pending: sha(state + ':' + verifier), expires, sender, last4 });
    const proof = seal(keyFor(key, 'browser'), callback + state, { id: s.id, verifier, expires });
    const q = new URLSearchParams({
      client_id: client.client_id,
      redirect_uri: callback,
      response_type: 'code',
      scope: SCOPE,
      access_type: 'offline',
      prompt: 'consent select_account',
      state,
      code_challenge_method: 'S256',
      code_challenge: sha(verifier),
    });
    return { url: auth + '?' + q, cookie: browserCookie(origin, state, proof) };
  }
  function proofFor(state, cookies) {
    if (demo || !configured || typeof state !== 'string' || !/^[\w-]{43}$/.test(state)) throw disconnected();
    try {
      const box = extractCookie(cookies, state),
        p = unseal(keyFor(key, 'browser'), callback + state, box);
      if (!p.id || !p.verifier || p.expires <= now()) throw disconnected();
      return p;
    } catch {
      throw disconnected();
    }
  }
  async function finish(s, { state, cookies, code }) {
    const p = proofFor(state, cookies);
    if (!can(s) || p.id !== s.id) throw disconnected();
    const { row, link } = await read(s);
    if (
      !row ||
      !link?.pending ||
      link.pending !== sha(state + ':' + p.verifier) ||
      link.expires <= now() ||
      !senders.includes(link.sender)
    )
      throw disconnected();
    // Take the state once, before going out to Google. Disconnect or a superseding flow wins any race.
    const claimed = await save(s, row, { claim: true, expires: link.expires });
    try {
      if (typeof code !== 'string' || !code || code.length > 2048) throw disconnected();
      const signal = AbortSignal.timeout(8000);
      const t = await request(fetcher, tokenUrl, signal, {
        params: {
          ...client,
          code,
          grant_type: 'authorization_code',
          redirect_uri: callback,
          code_verifier: p.verifier,
        },
        limit: 32000,
      });
      assertToken(t, true);
      const profile = await request(fetcher, API + 'profile?fields=emailAddress', signal, {
        access: t.access_token,
        limit: 8192,
      });
      const mailbox = String(profile.emailAddress || '')
        .trim()
        .toLowerCase();
      if (mailbox.length > 250 || !/^[-+.\w]+@[a-z0-9.-]+\.[a-z]{2,24}$/.test(mailbox)) throw disconnected();
      await save(s, claimed, {
        mailbox,
        refresh: t.refresh_token,
        sender: link.sender,
        last4: link.last4,
        at: now(),
      });
      return true;
    } catch {
      await store.remove(s, claimed.version).catch(() => {});
      throw disconnected();
    }
  }
  async function remove(s) {
    const { row, link } = await read(s);
    if (!row) return { ok: true };
    if (!(await store.remove(s, row.version))) throw retry();
    // Always forget the local grant first; Google may be unavailable or already disconnected.
    if (!demo && link?.refresh) {
      try {
        const r = await fetcher(revoke, {
          method: 'POST',
          redirect: 'error',
          signal: AbortSignal.timeout(3600),
          headers: { 'content-type': 'application/x-www-form-urlencoded' },
          body: new URLSearchParams({ token: link.refresh }).toString(),
        });
        await r.body?.cancel();
        if (r.ok) return { ok: true };
      } catch {}
      return { ok: true, revocationPending: true };
    }
    return { ok: true, revocationPending: !demo && !link };
  }
  async function status(s, rows = [], force = false) {
    const base = {
      enabled: !!can(s),
      demo,
      connected: false,
      upi: s.upi,
      senders: configured ? senders : [],
      hints: {},
      checked: 0,
      issue: '',
      next: 0,
      mailbox: '',
      sender: '',
      pending: false,
      eligible: 0,
      linked: false,
    };
    try {
      let { row, link } = await read(s);
      if (!row) return base;
      if (!can(s) || !link || (!senders.includes(link.sender) && !link.claim))
        return { ...base, linked: true, issue: 'settings' };
      if (!link.mailbox) return { ...base, pending: link.expires > now() };
      const time = now(),
        candidates = eligible(rows, s.upi, time);
      if (candidates.length > 80 || rows.length > 80)
        return {
          ...base,
          linked: true,
          connected: true,
          issue: 'volume',
          mailbox: demo ? 'Test inbox' : mailboxMask(link.mailbox),
          sender: link.sender,
        };
      const input = sha('email-reconciliation:1:' + candidates.map(signature).sort().join(':'));
      const due = demo
        ? input !== link.input || force
        : time >= Number(link.next || 0) || (force && time - Number(link.tried || 0) >= 20000);
      if (candidates.length && due && link.issue !== 'reauthorize') {
        if (!demo) {
          link = { ...link, next: time + 60000, tried: time };
          row = await save(s, row, link);
        }
        try {
          const result = demo
            ? {
                credits: candidates
                  .filter((r) => r.simulated)
                  .map((r) =>
                    parseBankCredit(demoCredit(r, { ...link, upi: s.upi }), { ...link, upi: s.upi }, time),
                  )
                  .filter(Boolean),
              }
            : await listCredits(fetcher, client, link, s.upi, time);
          const signals = compareCredits(candidates, result.credits);
          link = {
            ...link,
            ...(!demo ? { refresh: result.refresh } : {}),
            input,
            checked: time,
            issue: '',
            marks: candidates.filter((r) => signals[r.id]).map((r) => [signature(r), signals[r.id]]),
          };
        } catch (e) {
          link = {
            ...link,
            marks: [],
            checked: 0,
            issue: e instanceof GrantError ? 'reauthorize' : e?.status === 409 ? 'volume' : 'retry',
          };
        }
        await save(s, row, link);
      }
      const stamps = new Map(
        link.input === input && time - link.checked < 180000 && time >= link.checked && !link.issue
          ? link.marks
          : [],
      );
      const hints = Object.fromEntries(
        candidates.filter((r) => stamps.has(signature(r))).map((r) => [r.id, stamps.get(signature(r))]),
      );
      // Recheck *reported* references against the ledger on every display, even if cached.
      // The database sees order IDs or existing order reference digests, never a value taken from Gmail.
      const good = candidates.filter((r) => ['matched', 'account'].includes(hints[r.id]));
      if (good.length)
        for (const id of await store.conflicts(s, good)) if (hints[id]) hints[id] = 'ambiguous';
      return {
        ...base,
        linked: true,
        connected: true,
        mailbox: demo ? 'Test inbox' : mailboxMask(link.mailbox),
        sender: link.sender,
        checked: link.checked || 0,
        issue: link.issue || '',
        next: demo ? 0 : (link.tried || 0) + 20000,
        eligible: candidates.length,
        hints,
      };
    } catch {
      return { ...base, issue: 'unavailable' };
    }
  }
  return {
    begin,
    finish,
    remove,
    status,
    callbackAccount: (state, cookies) => proofFor(state, cookies).id,
    clearCookie: (state) => browserCookie(origin, String(state || ''), ''),
  };
}
// The paired app gets only the classifications and sync state, never an address, sender, token or message.
export function phoneSignals(state, rows) {
  const { enabled, connected, checked, issue, hints } = state;
  return {
    gmail: { enabled, connected, checked, issue },
    rows: rows.map((row) => ({ ...row, mailHint: hints[row.id] || '' })),
  };
}
export function completionPage(ok) {
  const title = ok ? 'Gmail connected' : 'Gmail was not connected';
  const text = ok
    ? 'Close this tab and return to the receiving desk. Email matches are for review only.'
    : 'Return to your desk and start a fresh sign-in. Use the same browser and a dedicated mailbox that is not already linked.';
  return `<!doctype html><html lang="en"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="referrer" content="no-referrer"><title>Inksett | ${title}</title><style>body{margin:0;background:#faf8f5;font:16px/1.6 system-ui;color:#251e1a}main{max-width:390px;margin:15vh auto;background:white;border:1px solid #eaded6;padding:30px;border-radius:23px}strong{color:#cd460e}h1{font-size:26px;letter-spacing:-.8px}</style><main><strong>Inksett</strong><h1>${title}</h1><p>${text}</p><small>Never enter a UPI PIN or OTP in Inksett.</small></main></html>`;
}
