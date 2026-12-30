'use client';
import React, { useEffect, useId, useRef, useState } from 'react';
import QRCode from 'qrcode';
import {
  ArrowUpRight,
  ArrowRight,
  ArrowLeft,
  Building2,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Clock3,
  Copy,
  Download,
  FlaskConical,
  HelpCircle,
  LoaderCircle,
  LockKeyhole,
  ReceiptText,
  RefreshCw,
  ScanLine,
  ShieldCheck,
  Smartphone,
  Store,
  TriangleAlert,
  X,
} from 'lucide-react';
import { CheckoutName } from '@/components/printly-pay/CheckoutName';
import './inksett.css';

export type State = 'open' | 'submitted' | 'confirmed' | 'rejected';
export type Kind = 'order' | 'subscription';
export type Bill = {
  token: string;
  number: string;
  title: string;
  amount: number;
  payee: string;
  upi: string;
  kind: Kind;
  state: State;
  created: number;
  expires: number;
  serverTime: number;
  demo: boolean;
  intent: string | null;
};
type Props = {
  bill: Bill;
  simulateFromQr?: boolean;
  onReport: (ref: string, simulate?: boolean) => Promise<void>;
  onCheck: () => Promise<void>;
  onRenew?: () => Promise<void>;
  onDesk?: () => void;
  onFinish?: () => void;
  onSwitch?: () => void;
  onCancel?: () => void;
  onTrack?: () => void;
  offline?: boolean;
  embedded?: boolean;
  recovered?: boolean;
};
const human = (error: unknown) => (error instanceof Error ? error.message : 'Please try again.');
export const money = (amount: number) =>
  '₹' + (amount / 100).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
export const niceDate = (at: number) =>
  new Date(at).toLocaleString('en-IN', {
    day: 'numeric',
    month: 'short',
    hour: 'numeric',
    minute: '2-digit',
    timeZone: 'Asia/Kolkata',
  });
export function Brand() {
  return (
    <span className="ik-brand">
      <img src="/inksett/mark.svg" alt="" width="34" height="34" />
      <CheckoutName />
    </span>
  );
}
export function Modal({
  title,
  children,
  onClose,
}: {
  title: string;
  children: React.ReactNode;
  onClose: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const id = useId();
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    d.showModal();
    const original = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      d.close();
      document.body.style.overflow = original;
    };
  }, []);
  return (
    <dialog
      dir="ltr"
      className="ik-modal ik-style"
      ref={ref}
      aria-labelledby={id}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onClick={(e) => {
        if (e.currentTarget === e.target) onClose();
      }}
    >
      <div className="ik-pop">
        <div className="ik-flex">
          <h2 id={id}>{title}</h2>
          <button type="button" className="ik-icon" aria-label="Close" onClick={onClose}>
            <X size={19} />
          </button>
        </div>
        {children}
      </div>
    </dialog>
  );
}
export function CopyButton({ value, label }: { value: string; label: string }) {
  const [result, setResult] = useState('');
  const [fallback, setFallback] = useState(false);
  async function copy() {
    try {
      await navigator.clipboard.writeText(value);
      setResult('Copied');
      window.setTimeout(() => setResult(''), 1700);
    } catch {
      setFallback(true);
    }
  }
  return (
    <>
      <button className="ik-copy" type="button" aria-label={'Copy ' + label} onClick={copy}>
        {result ? (
          <>
            <Check size={15} />
            Copied
          </>
        ) : (
          <Copy size={15} />
        )}
      </button>
      {fallback && (
        <Modal title={'Copy ' + label} onClose={() => setFallback(false)}>
          <p>Press and hold to copy this value.</p>
          <textarea className="ik-input" readOnly onFocus={(e) => e.target.select()} value={value} />
        </Modal>
      )}
    </>
  );
}
export function Help({ onClose, demo }: { onClose: () => void; demo: boolean }) {
  return (
    <Modal title="Payment help" onClose={onClose}>
      {demo && (
        <div className="ik-note">
          <FlaskConical size={19} /> Test mode uses a simulated app and a non-payable QR. Never send money in
          this demo.
        </div>
      )}
      <h3>How do I pay?</h3>
      <p>
        On your phone, tap “Pay with a UPI app”. Android may show a chooser or open your default app. On another
        device, scan the QR. Verify the payee and amount before authorising.
      </p>
      <h3>Money debited, still processing?</h3>
      <p>
        Do not pay twice. Return to this page, report your payment and keep the transaction reference. The
        recipient checks the credit before confirming it.
      </p>
      <h3>No app opened?</h3>
      <p>
        Use an external mobile browser with a supported UPI app, or scan from a second phone. Never enter your
        UPI PIN or OTP here.
      </p>
      <button type="button" className="ik-btn ik-main" onClick={onClose}>
        Got it
      </button>
    </Modal>
  );
}
function GoogleMark() {
  return (
    <span className="ik-google">
      <svg width="19" height="19" viewBox="0 0 24 24" aria-hidden="true">
        <path
          fill="#4285f4"
          d="M23.1 12.25c0-.79-.07-1.55-.2-2.25H12v4.26h6.22a5.32 5.32 0 0 1-2.3 3.43v2.83h3.73c2.18-2.02 3.45-4.91 3.45-8.27Z"
        />
        <path
          fill="#34a853"
          d="M12 23.5c3.1 0 5.7-1.03 7.63-2.81l-3.71-3c-1.04.74-2.34 1.16-3.92 1.16a6.9 6.9 0 0 1-6.5-4.71H1.68v2.98A11.5 11.5 0 0 0 12 23.5Z"
        />
        <path fill="#fbbc05" d="M5.5 14.14a6.9 6.9 0 0 1 0-4.32V6.85H1.68a11.55 11.55 0 0 0 0 10.27Z" />
        <path
          fill="#ea4335"
          d="M12 5.15c1.7 0 3.25.57 4.46 1.74l3.3-3.3A11.14 11.14 0 0 0 12 .5 11.5 11.5 0 0 0 1.68 6.85L5.5 9.82A6.88 6.88 0 0 1 12 5.15Z"
        />
      </svg>
      Pay
    </span>
  );
}
function AppMark({ i }: { i: number }) {
  return i === 0 ? (
    <GoogleMark />
  ) : i === 1 ? (
    <span className="ik-phonepe">
      <img src="/inksett/upi/phonepe.svg" alt="" />
      PhonePe
    </span>
  ) : i === 2 ? (
    <span className="ik-paytm" role="img" aria-label="Paytm" />
  ) : (
    <span className="ik-generic">
      <Smartphone size={18} /> UPI
    </span>
  );
}
export function PairBox({
  code,
  until,
  origin,
  download,
  testBuild = false,
}: {
  code?: string;
  until?: number;
  origin?: string | null;
  download?: string;
  testBuild?: boolean;
}) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  const address = origin || (typeof window !== 'undefined' ? window.location.origin : '');
  const text =
    code && address
      ? `IK1.${btoa(address).replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_')}.${code}`
      : '';
  return (
    <div className="ik-pair">
      <p>
        Install Inksett Desk on the Android phone that receives credits. Pair only your own phone. Keep the code
        private.
      </p>
      {download && (
        <a className="ik-btn ik-secondary" href={download} download>
          <Download size={17} />
          {testBuild ? 'Download Android test APK' : 'Download Android app'}
        </a>
      )}
      {code &&
        until &&
        (now >= until ? (
          <div className="ik-note">Code expired. Generate a new one.</div>
        ) : (
          <>
            <div className="ik-pair-code">
              <code>{text}</code>
              <CopyButton label="pairing code" value={text} />
            </div>
            <p>Paste in Inksett Desk · One use · {Math.ceil((until - now) / 1000)} seconds left</p>
          </>
        ))}
      <div className="ik-note">
        <ShieldCheck size={17} />
        The phone matches selected UPI alerts locally. It never sends notification text. Approve only after
        checking bank records.
      </div>
    </div>
  );
}
export function Checkout(props: Props) {
  const { bill: b, onReport, onCheck, onDesk, onRenew, onFinish, onSwitch, onTrack, offline } = props;
  const sub = b.kind === 'subscription',
    recipient = sub ? 'Printly admin' : 'shop owner';
  const storageKey = `ik-handoff:${b.token}`;
  const [reporting, setReporting] = useState(!!props.recovered);
  const [app, setApp] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');
  const [modal, setModal] = useState<'details' | 'help' | 'app' | null>(
    props.simulateFromQr && b.demo ? 'app' : null,
  );
  const [qr, setQr] = useState('');
  const [qrError, setQrError] = useState(false);
  const [ref, setRef] = useState('');
  const [seconds, setSeconds] = useState(300);
  const [renew, setRenew] = useState(false);
  const callback = useRef(onCheck);
  callback.current = onCheck;
  useEffect(() => {
    const start = Date.now();
    const update = () =>
      setSeconds(Math.max(0, Math.ceil((b.expires - b.serverTime - (Date.now() - start)) / 1000)));
    update();
    const t = window.setInterval(update, 1000);
    return () => window.clearInterval(t);
  }, [b.expires, b.serverTime]);
  useEffect(() => {
    if (b.state !== 'open') {
      setModal(null);
      setError('');
      setReporting(false);
      try {
        sessionStorage.removeItem(storageKey);
      } catch {}
    } else
      try {
        if (sessionStorage.getItem(storageKey)) setReporting(true);
      } catch {}
  }, [storageKey, b.state]);
  useEffect(() => {
    const restore = () => {
      if (document.visibilityState === 'visible') void callback.current().catch(() => {});
    };
    document.addEventListener('visibilitychange', restore);
    window.addEventListener('pageshow', restore);
    window.addEventListener('focus', restore);
    return () => {
      document.removeEventListener('visibilitychange', restore);
      window.removeEventListener('pageshow', restore);
      window.removeEventListener('focus', restore);
    };
  }, []);
  useEffect(() => {
    let current = true;
    if (b.state !== 'open') return;
    const url = b.demo ? `${window.location.origin}/pay/${b.token}?simulate=1` : b.intent;
    setQr('');
    setQrError(false);
    if (url)
      QRCode.toDataURL(url, {
        errorCorrectionLevel: 'M',
        margin: 4,
        width: 896,
        color: { dark: '#171717ff', light: '#ffffffff' },
      })
        .then((img) => {
          if (current) setQr(img);
        })
        .catch(() => {
          if (current) setQrError(true);
        });
    else setQrError(true);
    return () => {
      current = false;
    };
  }, [b.state, b.token, b.demo, b.intent]);
  function mark(on: boolean) {
    setReporting(on);
    setError('');
    setInfo('');
    try {
      if (on) sessionStorage.setItem(storageKey, '1');
      else sessionStorage.removeItem(storageKey);
    } catch {}
  }
  async function act(task: () => Promise<void>) {
    if (busy) return;
    setBusy(true);
    setError('');
    setInfo('');
    try {
      await task();
    } catch (e) {
      setError(human(e));
    } finally {
      setBusy(false);
    }
  }
  function paid(sim = false) {
    void act(async () => {
      setModal(null);
      mark(true);
      await onReport(ref, sim);
    });
  }
  function checkAgain() {
    void act(async () => {
      await onCheck();
      setInfo('Checked just now. This page also updates automatically.');
    });
  }
  const quiet = (
    <button type="button" className="ik-link" disabled={busy} onClick={checkAgain}>
      <RefreshCw size={15} className={busy ? 'ik-spin' : ''} />
      Check again
    </button>
  );
  const toReview = b.state === 'submitted';
  const done = b.state === 'confirmed';
  const closed = b.state === 'rejected';
  const expired = b.expires > 0 && seconds <= 0;
  const mmss = String(Math.floor(seconds / 60)).padStart(2, '0') + ':' + String(seconds % 60).padStart(2, '0');
  const amount = money(b.amount);
  const [whole, frac] = amount.split('.');
  function payContent() {
    if (done || closed || toReview)
      return (
        <div className={'ik-outcome ' + (done ? 'ik-done' : closed ? 'ik-closed' : '')} aria-live="polite">
          <div className="ik-burst">
            {done ? <Check strokeWidth={2.4} /> : closed ? <TriangleAlert /> : <Clock3 />}
          </div>
          <h2>
            {done
              ? sub
                ? 'Subscription approved'
                : 'Payment confirmed'
              : closed
                ? 'Payment not confirmed'
                : 'Processing payment'}
          </h2>
          <p>
            {done
              ? `${b.payee} confirmed ${amount}. ${b.demo ? 'This was a test. No money moved.' : sub ? 'Check your term in Printly.' : 'You can now follow your order.'}`
              : closed
                ? `Contact ${b.payee} with your UPI reference. If you were debited, do not pay again.`
                : `Your report is with the ${recipient}. We’ll update this page when they confirm the credit. Please don’t pay again.`}
          </p>
          {toReview && (
            <div className="ik-timeline">
              <span>
                <CheckCircle2 size={18} />
                Payment reported
              </span>
              <span>
                <LoaderCircle size={18} className="ik-spin" />
                Waiting for {recipient}
              </span>
            </div>
          )}
          {toReview && b.demo && onDesk && (
            <button type="button" className="ik-btn ik-main" onClick={onDesk}>
              Review as {sub ? 'admin' : 'shop owner'} <ArrowRight size={18} />
            </button>
          )}
          {toReview && quiet}
          {done && onFinish && (
            <button type="button" className="ik-btn ik-main" onClick={onFinish}>
              {props.embedded ? (sub ? 'View subscription' : 'Track order') : 'Try another checkout'}{' '}
              <ArrowRight size={17} />
            </button>
          )}
          {(done || closed) && (
            <button type="button" className="ik-link" onClick={() => setModal('details')}>
              <ReceiptText size={16} />
              View details
            </button>
          )}
        </div>
      );
    if (reporting)
      return (
        <form
          className="ik-outcome"
          onSubmit={(e) => {
            e.preventDefault();
            paid();
          }}
        >
          <div className="ik-burst">
            <ScanLine />
          </div>
          <h2>Checking payment</h2>
          <p>
            If {amount} was debited, notify {sub ? 'Printly' : 'the shop'} so they can verify the transfer. Do
            not pay twice.
          </p>
          <label className="ik-field">
            UPI transaction reference {sub ? '' : '(optional)'}
            <input
              className="ik-input"
              value={ref}
              autoComplete="off"
              maxLength={40}
              minLength={8}
              required={sub}
              onChange={(e) => setRef(e.target.value)}
              placeholder="Reference from your UPI app"
            />
          </label>
          <button type="submit" className="ik-btn ik-main" disabled={busy}>
            {busy ? (
              <LoaderCircle className="ik-spin" size={19} />
            ) : (
              <>
                I’ve paid · Notify {sub ? 'Printly' : 'shop'}
                <ArrowRight size={18} />
              </>
            )}
          </button>
          <button
            type="button"
            className="ik-link"
            disabled={busy}
            onClick={() => {
              mark(false);
              void onCheck().catch(() => {});
            }}
          >
            <ArrowLeft size={15} /> I haven’t paid
          </button>
        </form>
      );
    if (offline && !b.demo)
      return (
        <div className="ik-outcome">
          <div className="ik-burst">
            <RefreshCw />
          </div>
          <h2>Check before paying</h2>
          <p>We need to check the latest payment status before showing a payable code.</p>
          {quiet}
          <button type="button" className="ik-link" onClick={() => mark(true)}>
            I’ve already paid
          </button>
        </div>
      );
    if (expired)
      return (
        <div className="ik-outcome">
          <div className="ik-burst">
            <Clock3 />
          </div>
          <h2>QR code paused</h2>
          <p>
            This checkout window has ended. If you already paid, report your transfer instead of paying again.
          </p>
          <button type="button" className="ik-btn ik-main" onClick={() => mark(true)}>
            I’ve already paid
          </button>
          {onRenew && (
            <>
              <label className="ik-inline-check">
                <input type="checkbox" checked={renew} onChange={(e) => setRenew(e.target.checked)} />I checked
                that I was not debited.
              </label>
              <button
                type="button"
                className="ik-link"
                disabled={!renew || busy}
                onClick={() =>
                  void act(async () => {
                    await onRenew();
                    setRenew(false);
                  })
                }
              >
                <RefreshCw size={15} />
                Reopen payment
              </button>
            </>
          )}
        </div>
      );
    const btn = (
      <>
        <Smartphone size={19} strokeWidth={2.05} />
        <span>Pay with a UPI app</span>
        <ArrowUpRight size={19} />
      </>
    );
    return (
      <>
        <div className="ik-flex ik-payment-head">
          <h2>Pay with UPI</h2>
          {b.expires > 0 && (
            <span className="ik-timer" aria-label={'Time left ' + mmss}>
              <Clock3 size={15} />
              {mmss}
            </span>
          )}
        </div>
        <p className="ik-tip">
          {b.demo ? 'Scan the test QR or try a UPI app below.' : 'Scan this QR code with any UPI app.'}
        </p>
        <div className="ik-codebox">
          <i />
          <i />
          <i />
          <i />
          {qr ? (
            <img
              src={qr}
              alt={
                b.demo ? 'Non-payable QR for a test checkout' : 'UPI payment QR for ' + b.payee + ' · ' + amount
              }
            />
          ) : qrError ? (
            <p>QR unavailable. Use the app button.</p>
          ) : (
            <LoaderCircle className="ik-spin" />
          )}
        </div>
        <div className="ik-apps" aria-label="Compatible apps include Google Pay, PhonePe and Paytm">
          <AppMark i={0} />
          <AppMark i={1} />
          <AppMark i={2} />
        </div>
        <div className="ik-or">or</div>
        {b.demo ? (
          <button
            type="button"
            className="ik-btn ik-main ik-pay"
            onClick={() => {
              setApp('');
              setModal('app');
            }}
          >
            {btn}
          </button>
        ) : b.intent && /^upi:\/\/pay\?/i.test(b.intent) ? (
          <a
            href={b.intent}
            className="ik-btn ik-main ik-pay"
            onClick={() => {
              try {
                sessionStorage.setItem(storageKey, '1');
              } catch {}
              window.setTimeout(() => mark(true), 100);
            }}
          >
            {btn}
          </a>
        ) : (
          <p role="alert">Payment details unavailable. Please contact the recipient.</p>
        )}
        <div className="ik-already">
          Already paid?{' '}
          <button
            type="button"
            className="ik-link"
            onClick={() => {
              mark(true);
              void onCheck().catch(() => {});
            }}
          >
            Check status <ChevronRight size={15} />
          </button>
        </div>
      </>
    );
  }
  return (
    <div className="ik-style ik-frame" dir="ltr">
      <section className="ik-card" aria-label="UPI checkout">
        <div className="ik-left">
          <div className="ik-merchant">
            <div className="ik-store">{sub ? <Building2 size={23} /> : <Store size={24} />}</div>
            <div>
              <strong>{b.payee}</strong>
              <span>
                {sub ? 'Subscription' : 'Print order'} <b>·</b> #{b.number}
              </span>
            </div>
          </div>
          {!b.demo && <div className="ik-upi">{b.upi}</div>}
          <div className={'ik-amt' + (whole.length > 7 ? ' ik-wide-amount' : '')}>
            <div>{done ? 'Amount paid' : 'Amount to pay'}</div>
            <strong>
              {whole}
              <em>.{frac}</em>
            </strong>
          </div>
          <button type="button" className="ik-detail" onClick={() => setModal('details')}>
            {sub ? 'Subscription details' : 'View order details'} <ChevronDown size={15} />
          </button>
          <img className="ik-art" src="/inksett/printer.webp" alt="" width="1160" height="928" />
        </div>
        <div className="ik-right">
          {payContent()}
          {error && (
            <p role="alert" className="ik-error">
              {error}
            </p>
          )}
          {offline && !done && !closed && (
            <p role="status" className="ik-error">
              Connection interrupted. We’ll keep checking. If debited, don’t pay again.
            </p>
          )}
          {!offline && info && toReview && (
            <p className="ik-info" role="status">
              {info}
            </p>
          )}
        </div>
      </section>
      <footer className="ik-foot">
        {props.embedded && <Brand />}
        <span>
          <ShieldCheck size={16} />
          Never share your UPI PIN or OTP
        </span>
        {props.embedded && (
          <button type="button" className="ik-link" onClick={() => setModal('help')}>
            <HelpCircle size={15} /> Help
          </button>
        )}
        {onTrack && !done && (
          <button className="ik-link" type="button" onClick={onTrack}>
            Track order <ArrowUpRight size={14} />
          </button>
        )}
      </footer>
      {modal === 'details' && (
        <Modal title={sub ? 'Subscription details' : 'Order details'} onClose={() => setModal(null)}>
          <div className="ik-data">
            <div>
              <span>Recipient</span>
              <b>{b.payee}</b>
            </div>
            <div>
              <span>UPI ID</span>
              <b>{b.upi}</b>
              <CopyButton value={b.upi} label="UPI ID" />
            </div>
            <div>
              <span>{sub ? 'Request' : 'Order'}</span>
              <b>#{b.number}</b>
              <CopyButton value={b.number} label="order number" />
            </div>
            <div>
              <span>For</span>
              <b>{b.title}</b>
            </div>
            <div>
              <span>Total</span>
              <b>{amount}</b>
            </div>
          </div>
          <div className="ik-note">
            <LockKeyhole size={16} />
            {b.demo
              ? 'Test details only. Do not send money.'
              : `Payment goes directly to ${b.payee}. Authorise only in your UPI app.`}
          </div>
          {onSwitch && (
            <button
              className="ik-btn ik-secondary"
              type="button"
              onClick={() => {
                setModal(null);
                onSwitch();
              }}
            >
              Switch test checkout
            </button>
          )}
          {props.onCancel && b.state === 'open' && (
            <button
              className="ik-link"
              type="button"
              onClick={() => {
                setModal(null);
                props.onCancel?.();
              }}
            >
              Cancel unpaid request
            </button>
          )}
        </Modal>
      )}
      {modal === 'help' && <Help onClose={() => setModal(null)} demo={b.demo} />}
      {modal === 'app' && b.demo && b.state === 'open' && (
        <Modal title={app || 'Choose a UPI app'} onClose={() => setModal(null)}>
          <div className="ik-note">
            <FlaskConical size={17} />
            Test mode · This simulates the handoff. No bank or payment app will be contacted.
          </div>
          {app ? (
            <>
              <div className="ik-sim">
                <div>Test payment to {b.payee}</div>
                <strong>{amount}</strong>
              </div>
              <button
                type="button"
                className="ik-btn ik-main"
                disabled={busy || expired}
                onClick={() => paid(true)}
              >
                {expired ? 'Test QR paused' : 'Simulate payment'} <ArrowRight size={17} />
              </button>
              <button
                type="button"
                className="ik-link"
                onClick={() => {
                  setModal(null);
                  mark(true);
                }}
              >
                Return without paying
              </button>
            </>
          ) : (
            <div className="ik-applist">
              {['Google Pay', 'PhonePe', 'Paytm', 'Another UPI app'].map((name, i) => (
                <button type="button" key={name} onClick={() => setApp(name)}>
                  <AppMark i={i} />
                  <span>{name}</span>
                  <ChevronRight size={17} />
                </button>
              ))}
            </div>
          )}
        </Modal>
      )}
    </div>
  );
}
