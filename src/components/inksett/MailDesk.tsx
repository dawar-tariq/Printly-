'use client';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowUpRight,
  ChevronRight,
  CircleAlert,
  FlaskConical,
  LoaderCircle,
  LockKeyhole,
  Mail,
  MailCheck,
  RefreshCw,
  ShieldCheck,
  Unplug,
} from 'lucide-react';
import { Modal, money, niceDate } from './Checkout';
import './mail.css';

type Mark = 'matched' | 'account' | 'incomplete' | 'ambiguous' | 'conflict';
type Status = {
  enabled: boolean;
  connected: boolean;
  linked: boolean;
  pending: boolean;
  demo: boolean;
  upi: string;
  senders: string[];
  sender: string;
  mailbox: string;
  eligible: number;
  issue: string;
  checked: number;
  next: number;
  hints: Record<string, Mark>;
  pendingRows?: { id: string; number: string; amount: number; reviewPath: string }[];
};
type Action = 'connect' | 'disconnect' | 'status' | 'check';
const errors: Record<string, string> = {
  retry: 'Gmail didn’t respond. Check the bank directly or try again in a minute.',
  reauthorize: 'Google access expired. Disconnect this mailbox and sign in again.',
  settings:
    'This link no longer fits the receiving account or server settings. Disconnect it and set up a new link.',
  volume: 'Too many alerts or reports to compare safely. Check the bank directly.',
  unavailable: 'Gmail checks are unavailable. Refresh the desk or check the bank directly.',
};
const marks: Record<Mark, [string, string]> = {
  matched: ['Gmail match', 'Amount, receiving UPI ID and reported reference match a recent alert.'],
  account: [
    'Masked account only',
    'Amount and reference match a masked account ending. The email did not verify the UPI ID.',
  ],
  incomplete: [
    'Missing reference',
    'The amount fits, but a complete reference is missing. This is not a match.',
  ],
  ambiguous: ['Check duplicates', 'This credit could belong to another payment. Do not use it twice.'],
  conflict: [
    'Details differ',
    'A recent alert differs in amount or reference. Leave this report pending while you investigate.',
  ],
};
// Separate from checkout and from payment submissions: Gmail can be unavailable without blocking the desk.
export function useMailDesk(endpoint: string, access: string, shopId: string | null, watch: string) {
  const [state, setState] = useState<Status | null>(null);
  const [busy, setBusy] = useState<Action | null>(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [google, setGoogle] = useState('');
  const latest = useRef(0),
    running = useRef<Action | null>(null);
  const run = useCallback(
    async (action: Action = 'status', payload: Record<string, unknown> = {}) => {
      if (running.current && (action === 'status' || running.current !== 'status')) return;
      const seq = ++latest.current;
      running.current = action;
      setBusy(action);
      setError('');
      if (action !== 'status') setNotice('');
      try {
        const call = async (a: Action) => {
          const r = await fetch(endpoint, {
            method: 'POST',
            headers: {
              'content-type': 'application/json',
              ...(access ? { authorization: 'Bearer ' + access } : {}),
            },
            credentials: 'same-origin',
            cache: 'no-store',
            redirect: 'error',
            signal: AbortSignal.timeout(13500),
            body: JSON.stringify({
              action: a,
              ...(!access ? { shopId } : {}),
              ...(a === 'connect' ? payload : {}),
            }),
          });
          const result = await r.json().catch(() => null);
          if (!r.ok || !result)
            throw Error(
              typeof result?.error === 'string'
                ? result.error
                : result?.error?.message || 'Gmail is unavailable. Check your access and retry.',
            );
          return result;
        };
        let data = await call(action);
        if (seq !== latest.current) return;
        if (action === 'connect' || action === 'disconnect') {
          setGoogle('');
          if (action === 'connect' && data.url) {
            const target = new URL(data.url);
            if (target.origin !== 'https://accounts.google.com' || target.pathname !== '/o/oauth2/v2/auth')
              throw Error('Sign-in is unavailable.');
            setGoogle(target.href);
          }
          if (action === 'disconnect') {
            setState(null);
            setNotice(
              data.revocationPending
                ? 'Removed locally. Also revoke this app in your Google Account under third-party connections.'
                : 'Inbox disconnected. Your payments and phone link are unchanged.',
            );
          }
          data = await call('status');
        }
        if (seq !== latest.current) return;
        if (!data.pending || data.connected) setGoogle('');
        setState(data);
      } catch (e) {
        if (seq !== latest.current) return;
        if (action === 'status' || action === 'check') setState(null);
        setError(
          e instanceof Error && e.name === 'Error'
            ? e.message
            : 'Could not reach the receiving desk. Retry or check your bank directly.',
        );
      } finally {
        if (seq === latest.current) {
          running.current = null;
          setBusy(null);
        }
      }
    },
    [access, endpoint, shopId],
  );
  useEffect(
    () => () => {
      latest.current++;
      running.current = null;
    },
    [run],
  );
  useEffect(() => {
    void run();
  }, [run, watch]);
  const pending = !!state?.pending;
  useEffect(() => {
    const sync = () => {
      if (document.visibilityState === 'visible') void run();
    };
    const t = window.setInterval(sync, pending ? 4500 : 18000);
    document.addEventListener('visibilitychange', sync);
    window.addEventListener('focus', sync);
    return () => {
      window.clearInterval(t);
      window.removeEventListener('focus', sync);
      document.removeEventListener('visibilitychange', sync);
    };
  }, [pending, run]);
  return { state, run, busy, error, notice, google };
}
type Control = ReturnType<typeof useMailDesk>;
export function MailStrip({ control: c, open, demo }: { control: Control; open: () => void; demo: boolean }) {
  const s = c.state,
    linked = s?.connected;
  const caption =
    c.error || s?.issue
      ? 'Needs attention'
      : linked
        ? s.demo
          ? 'Test inbox linked'
          : s.mailbox
        : s?.pending
          ? 'Finish sign-in'
          : demo
            ? 'Try a simulated bank email'
            : s?.enabled
              ? 'Compare bank emails'
              : 'Set up on the server';
  return (
    <button
      className={'ik-mailstrip' + (linked ? ' linked' : '')}
      type="button"
      onClick={open}
      aria-label="Gmail alerts"
    >
      <span className="ik-mail-icon">{linked ? <MailCheck size={20} /> : <Mail size={20} />}</span>
      <span className="ik-mailtext">
        <b>Gmail alerts</b>
        <small>{caption}</small>
      </span>
      <span className="ik-mail-action">
        {linked || s?.linked
          ? 'Manage'
          : s?.pending
            ? 'Continue'
            : demo
              ? 'Try it'
              : s?.enabled
                ? 'Connect'
                : 'Setup'}{' '}
        <ChevronRight size={16} />
      </span>
    </button>
  );
}
export function MailHint({
  state: s,
  id,
  small = false,
}: {
  state: Status | null;
  id: string;
  small?: boolean;
}) {
  if (!s?.connected) return null;
  const mark = s.hints[id];
  const hit = mark === 'matched' || mark === 'account';
  const Icon = hit ? MailCheck : mark ? CircleAlert : Mail;
  if (small)
    return mark ? (
      <span className={'ik-mailtag ' + (hit ? 'found' : 'caution')} title={marks[mark][1]}>
        <Icon size={14} /> {s.demo ? 'Test · ' : ''}
        {marks[mark][0]}
      </span>
    ) : null;
  return (
    <div className={'ik-mail-result ' + (hit ? 'found' : mark ? 'caution' : '')}>
      <Icon size={18} />
      <div>
        <b>
          {s.demo ? 'Test · ' : ''}
          {mark ? marks[mark][0] : s.issue ? 'Gmail unavailable' : 'No Gmail match yet'}
        </b>
        <span>
          {mark
            ? marks[mark][1]
            : errors[s.issue] ||
              'Emails may arrive late or use an unsupported format. Check the bank even if no alert appears.'}
        </span>
        {hit && <span>Not proof of payment. Verify in the bank before approving.</span>}
      </div>
    </div>
  );
}
type PanelProps = { control: Control; onReview?: () => void };
export function MailPanel(props: PanelProps) {
  // Remount before showing a different receiver. A delayed effect must never
  // reuse prior consent or clear the first click on the freshly loaded form.
  const recipient = props.control.state;
  const key = JSON.stringify([recipient?.connected, recipient?.upi]);
  return <ReceiverMailPanel key={key} {...props} />;
}
function ReceiverMailPanel({ control: c, onReview }: PanelProps) {
  const s = c.state;
  const [sender, setSender] = useState(''),
    [last4, setLast4] = useState(''),
    [consent, setConsent] = useState(false),
    [remove, setRemove] = useState(false);
  const [time, setTime] = useState(Date.now());
  useEffect(() => {
    setTime(Date.now());
    if (!s?.next || s.next <= Date.now()) return;
    const id = window.setInterval(() => {
      setTime(Date.now());
      if (Date.now() >= s.next) window.clearInterval(id);
    }, 1000);
    return () => clearInterval(id);
  }, [s?.next]);
  const working = !!c.busy && c.busy !== 'status';
  const wait = Math.min(20, Math.max(0, Math.ceil(((s?.next || 0) - time) / 1000)));
  const selected = s?.senders.includes(sender) ? sender : s?.senders.length === 1 ? s.senders[0] : '';
  const issue = c.error || errors[s?.issue || ''];
  return (
    <div className="ik-mail-panel">
      {s && (
        <div className="ik-mail-target">
          <span className="ik-mail-icon">{s.connected ? <MailCheck size={21} /> : <Mail size={21} />}</span>
          <span>
            <small>Receiving UPI ID</small>
            <b>{s.upi || 'Set a UPI ID first'}</b>
          </span>
          {s.connected && <strong>{s.demo ? 'Test' : 'Linked'}</strong>}
        </div>
      )}
      {issue && (
        <div className="ik-note" role="alert">
          <CircleAlert size={17} />
          {issue}
        </div>
      )}
      {c.notice && (
        <div className="ik-note" role="status">
          {c.notice}
        </div>
      )}
      {!s &&
        (c.busy ? (
          <p role="status">
            <LoaderCircle size={18} className="ik-spin" /> Checking settings…
          </p>
        ) : (
          <button className="ik-btn ik-secondary" type="button" onClick={() => void c.run()}>
            Retry
          </button>
        ))}
      {s && !s.linked && !s.enabled && !s.issue && (
        <>
          <h3>Gmail isn’t set up yet</h3>
          <p>
            The operator needs a receiving UPI ID, Google web client and approved bank sender. On Termux, see
            the Gmail section in Start Here. You can review payments without connecting email.
          </p>
        </>
      )}
      {s &&
        !s.linked &&
        s.enabled &&
        !s.issue &&
        (s.demo ? (
          <>
            <div className="ik-note">
              <FlaskConical size={17} />
              No Gmail sign-in. Only sample alerts are used in test mode.
            </div>
            <h3>Try a bank email</h3>
            <p>
              Use the test inbox, then simulate a UPI payment in Checkout. Return here to compare the
              recipient, amount and reference with a sample credit alert.
            </p>
            <button
              type="button"
              disabled={working}
              className="ik-btn ik-main"
              onClick={() => void c.run('connect', { sender: s.senders[0], consent: true })}
            >
              <Mail size={18} />
              Use test inbox
            </button>
          </>
        ) : s.pending && c.google ? (
          <>
            <h3>Choose your bank-alert inbox</h3>
            <p>
              A new tab will open. Sign in on Google, then return here. This request expires in 10 minutes.
            </p>
            <a className="ik-btn ik-main" href={c.google} target="_blank" rel="noopener noreferrer">
              Continue to Google <ArrowUpRight size={17} />
            </a>
            <button
              className="ik-link ik-mail-link"
              type="button"
              disabled={working}
              onClick={() => void c.run('disconnect')}
            >
              Cancel sign-in
            </button>
          </>
        ) : (
          <>
            <p>
              Choose the <b>dedicated inbox</b> that already receives credits for this UPI ID. A UPI ID does
              not identify a Google account.
            </p>
            <label className="ik-field">
              Bank alert sender
              <select
                className="ik-input"
                required
                value={selected}
                onChange={(e) => setSender(e.target.value)}
              >
                <option value="" disabled>
                  Select a verified sender
                </option>
                {s.senders.map((addr) => (
                  <option key={addr}>{addr}</option>
                ))}
              </select>
            </label>
            <label className="ik-field">
              Receiving account’s last 4 digits (optional)
              <input
                className="ik-input"
                placeholder="Only if emails omit the UPI ID"
                autoComplete="off"
                inputMode="numeric"
                maxLength={4}
                value={last4}
                onChange={(e) => setLast4(e.target.value.replace(/\D/g, '').slice(0, 4))}
              />
            </label>
            <div className="ik-note">
              <LockKeyhole size={17} />
              <div>
                <b>Read-only access covers the whole mailbox.</b> The dashboard searches recent UPI alerts from this
                sender for pending reports. It cannot send, edit or delete mail.
              </div>
            </div>
            <details>
              <summary>What is read and kept?</summary>
              <p>
                The server reads the Gmail address and filtered emails in memory. It stores an encrypted
                Google grant, address, sender, optional digits and match flags, not the emails. Only the
                receiving desk and its paired phone see the hints. Disconnect to delete the link and request
                revocation. No use for advertising or AI training.
              </p>
            </details>
            <label className="ik-inline-check">
              <input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} />I own
              this mailbox and agree to these checks for this desk and its paired phone.
            </label>
            <button
              type="button"
              className="ik-btn ik-main"
              disabled={working || !consent || !selected || (!!last4 && last4.length !== 4)}
              onClick={() => void c.run('connect', { sender: selected, last4, consent })}
            >
              <Mail size={17} />
              {s.pending ? 'Restart Google sign-in' : 'Connect Gmail'}
            </button>
          </>
        ))}
      {s?.connected && (
        <>
          <div className="ik-data">
            <div>
              <span>Inbox</span>
              <b>{s.mailbox}</b>
            </div>
            <div>
              <span>Bank sender</span>
              <b>{s.sender}</b>
            </div>
            <div>
              <span>Last check</span>
              <b>{s.checked ? niceDate(s.checked) : 'Not checked yet'}</b>
            </div>
          </div>
          {!s.issue && (
            <p role="status">
              {s.eligible
                ? `${Object.keys(s.hints).filter((id) => ['matched', 'account'].includes(s.hints[id])).length} of ${s.eligible} recent reports matched. `
                : 'Waiting for a recent customer report. '}
              {s.demo
                ? 'Only simulated transfers create sample emails.'
                : 'While this desk or your paired inbox is open, checks run about once a minute.'}
            </p>
          )}
          {!!s.pendingRows?.length && (
            <div className="ik-mail-queue">
              {s.pendingRows.map((r) => (
                <a key={r.id} href={r.reviewPath} className="ik-mail-item" onClick={onReview}>
                  <b>
                    #{r.number} · {money(r.amount)}
                  </b>
                  <MailHint state={s} id={r.id} small />
                  <ChevronRight size={16} />
                </a>
              ))}
            </div>
          )}
          {!!s.eligible && s.issue !== 'reauthorize' && (
            <button
              type="button"
              className="ik-btn ik-secondary"
              disabled={!!c.busy || wait > 0}
              onClick={() => void c.run('check')}
            >
              <RefreshCw size={16} className={c.busy === 'check' ? 'ik-spin' : ''} />
              {wait ? `Check again in ${wait}s` : 'Check now'}
            </button>
          )}
          <div className="ik-note">
            <ShieldCheck size={18} />
            An email never approves a payment. Compare the actual credit in your bank before you confirm.
          </div>
        </>
      )}
      {s?.linked &&
        (remove ? (
          <>
            <h3>Disconnect this inbox?</h3>
            <p>This removes its stored grant and matches. Your orders and Android pairing will not change.</p>
            <button
              className="ik-btn ik-secondary"
              type="button"
              disabled={working}
              onClick={() => void c.run('disconnect')}
            >
              Yes, disconnect
            </button>
            <button className="ik-link ik-mail-link" type="button" onClick={() => setRemove(false)}>
              Keep inbox
            </button>
          </>
        ) : (
          <button type="button" className="ik-link ik-mail-link" onClick={() => setRemove(true)}>
            <Unplug size={15} /> Disconnect inbox
          </button>
        ))}
    </div>
  );
}
export function PrintlyMailDesk({ shopId, close }: { shopId?: string; close: () => void }) {
  const c = useMailDesk('/api/inksett/gmail', '', shopId || null, '');
  return (
    <Modal title="Gmail alerts" onClose={close}>
      <MailPanel control={c} onReview={close} />
    </Modal>
  );
}
