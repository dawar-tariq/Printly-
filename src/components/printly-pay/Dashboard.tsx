'use client';
import { useEffect, useRef, useState, useCallback, type FormEvent } from 'react';
import {
  ArrowRight,
  ArrowUpRight,
  ArrowLeft,
  Check,
  CreditCard,
  ChevronLeft,
  ChevronRight,
  Clock3,
  FileText,
  LockKeyhole,
  Palette,
  RefreshCw,
  Search,
  ShieldCheck,
  Store,
  WalletCards,
  X,
} from 'lucide-react';
import { formatPaiseExact as money } from '@/lib/format';
import {
  DEFAULT_BRAND,
  PER_KIND,
  PG_HOME,
  PRACTICE_URL,
  cleanName,
  type PgSnapshot,
  type Portal,
  type PgPayment,
} from '@/lib/printly-pay/shared';
import s from './Dashboard.module.css';

const titles = { admin: 'Super admin', billing: 'Subscription admin', shop: 'Shop owner' };
const labels = { order: 'Print order', subscription: 'Subscription' };
const time = (date: string, full = false) =>
  new Intl.DateTimeFormat('en-IN', {
    timeZone: 'Asia/Kolkata',
    day: 'numeric',
    month: 'short',
    ...(full ? { year: 'numeric' } : { hour: '2-digit', minute: '2-digit' }),
  }).format(new Date(date));
const sum = (rows: PgPayment[]) => rows.reduce((n, item) => n + item.amount, 0);
const showProblem = (status: number) =>
  status === 401
    ? 'Your session ended. Sign in to Printly again.'
    : status === 403
      ? 'You do not have permission to view this dashboard.'
      : status === 404
        ? 'The payment dashboard is not enabled here.'
        : 'We could not refresh the payment records. Try again.';

function EditName({
  snapshot,
  onSaved,
}: {
  snapshot: PgSnapshot;
  onSaved: (name: string, version: number) => void;
}) {
  const [draft, setDraft] = useState(snapshot.brand),
    [busy, setBusy] = useState(false),
    [error, setError] = useState('');
  const dialog = useRef<HTMLDialogElement>(null);
  const value = cleanName(draft);
  if (snapshot.portal !== 'admin' || snapshot.editVersion === null) return null;
  const open = () => {
    setDraft(snapshot.brand);
    setError('');
    dialog.current?.showModal();
  };
  async function save(e: FormEvent) {
    e.preventDefault();
    if (busy || !value || value === snapshot.brand) return;
    setError('');
    setBusy(true);
    try {
      const response = await fetch('/api/admin/pg', {
        method: 'PUT',
        cache: 'no-store',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: value, version: snapshot.editVersion }),
        signal: AbortSignal.timeout(12000),
      });
      if (!response.ok) {
        setError(
          response.status === 409
            ? 'This name changed elsewhere. Close and refresh first.'
            : response.status === 403
              ? 'Administrator access required.'
              : 'Save not confirmed. Refresh before trying again.',
        );
        return;
      }
      const next = await response.json();
      if (next.name !== value || next.version !== Number(snapshot.editVersion) + 1) throw Error();
      dialog.current?.close();
      onSaved(value, next.version);
    } catch {
      setError('Save not confirmed. Refresh before trying again.');
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <button type="button" className={s.button} onClick={open}>
        <Palette size={16} />
        Brand settings
      </button>
      <dialog
        aria-labelledby="pg-brand-title"
        className={s.dialog}
        ref={dialog}
        onCancel={(e) => {
          if (busy) e.preventDefault();
        }}
      >
        <form onSubmit={save}>
          <div className={s.between}>
            <h2 id="pg-brand-title">Brand settings</h2>
            <button
              disabled={busy}
              type="button"
              className={s.button}
              aria-label="Close"
              onClick={() => dialog.current?.close()}
            >
              <X size={17} />
            </button>
          </div>
          <p>
            Appears on private PG dashboards and the optional Printly Pay checkout. The public practice site
            keeps its own settings.
          </p>
          <label>
            Display name
            <input
              value={draft}
              maxLength={36}
              disabled={busy}
              autoComplete="off"
              required
              dir="auto"
              onChange={(e) => {
                setDraft(e.target.value);
                setError('');
              }}
            />
          </label>
          <div className={s.preview}>
            <WalletCards size={20} />
            <bdi>{value || 'Your display name'}</bdi>
          </div>
          {!value && (
            <p role="alert">Use up to 36 characters, including a letter or number. No links or UPI IDs.</p>
          )}
          <p>
            <strong>This does not rename a recipient or change a UPI ID.</strong>
          </p>
          {error && <p role="alert">{error}</p>}
          <div className={s.actions}>
            <button
              type="button"
              className={s.button}
              disabled={busy}
              onClick={() => setDraft(DEFAULT_BRAND)}
            >
              Use default
            </button>
            <button type="submit" className={s.primary} disabled={busy || !value || value === snapshot.brand}>
              {busy ? 'Saving…' : 'Save name'}
            </button>
          </div>
        </form>
      </dialog>
    </>
  );
}

function Feed({ data }: { data: PgSnapshot }) {
  const [term, setTerm] = useState(''),
    [kind, setKind] = useState(''),
    [page, setPage] = useState(0);
  const size = 8;
  const rows = data.payments.filter(
    (p) =>
      (!kind || p.kind === kind) &&
      [p.shop, p.shortRef, p.status, p.term].join(' ').toLowerCase().includes(term.trim().toLowerCase()),
  );
  const total = Math.ceil(rows.length / size),
    current = Math.max(0, Math.min(total - 1, page));
  const both = data.portal === 'admin' || data.shop?.active;
  return (
    <section className={s.feed} aria-labelledby="pg-heading">
      <div className={s.feedHead}>
        <div>
          <h2 id="pg-heading">{data.review ? 'Submitted reports' : 'Recent payments'}</h2>
          <p>
            Up to {PER_KIND} per category · created in IST
            {data.limited ? ' · older records in Printly' : ''}
          </p>
        </div>
        <div className={s.filters}>
          <label className={s.search}>
            <Search size={15} />
            <input
              type="search"
              aria-label="Search visible payments"
              value={term}
              onChange={(e) => {
                setTerm(e.target.value);
                setPage(0);
              }}
              placeholder={data.portal === 'shop' ? 'Reference or status' : 'Shop, ref or status'}
            />
          </label>
          {both && (
            <select
              value={kind}
              aria-label="Payment type"
              onChange={(e) => {
                setKind(e.target.value);
                setPage(0);
              }}
            >
              <option value="">All types</option>
              <option value="order">Orders</option>
              <option value="subscription">Subscriptions</option>
            </select>
          )}
        </div>
      </div>
      <div aria-hidden="true" className={s.labels}>
        <span>Shop / reference</span>
        <span>Type</span>
        <span>Created</span>
        <span>Status</span>
        <span>Amount</span>
      </div>
      {rows.slice(current * size, (current + 1) * size).map((row) => {
        const allowedOrder =
          data.portal === 'shop' &&
          data.shop?.active &&
          row.kind === 'order' &&
          row.orderPath &&
          /^\/shop\/orders\/[0-9a-f-]{36}$/i.test(row.orderPath);
        const Icon = row.kind === 'order' ? FileText : CreditCard;
        const content = (
          <>
            <div className={s.identity}>
              <span data-kind={row.kind} className={s.symbol}>
                <Icon size={16} />
              </span>
              <div>
                <bdi title={row.shop}>{row.shop}</bdi>
                <small>{row.shortRef}</small>
              </div>
            </div>
            <span className={s.kind}>
              {row.term === 'Six months'
                ? 'Six-month plan'
                : row.term
                  ? row.term + ' plan'
                  : labels[row.kind]}
            </span>
            <time dateTime={row.created} title={time(row.created, true)}>
              {time(row.created)}
            </time>
            <span className={s.state} data-status={row.status}>
              {row.status}
            </span>
            <strong className={s.price}>
              {money(row.amount)}
              {allowedOrder && <ChevronRight size={14} />}
            </strong>
          </>
        );
        const key = [row.kind, row.shortRef, row.created].join(':');
        return allowedOrder ? (
          <a key={key} className={s.row} href={row.orderPath!}>
            {content}
          </a>
        ) : (
          <div key={key} className={s.row}>
            {content}
          </div>
        );
      })}
      {!rows.length && (
        <div className={s.empty}>
          <Check size={22} />
          {term || kind
            ? 'No matches in this selection.'
            : data.review
              ? 'No submitted reports to show.'
              : 'No UPI activity to show yet.'}
        </div>
      )}
      {total > 1 && (
        <div className={s.pager}>
          <span>
            {current + 1} / {total}
          </span>
          <button
            type="button"
            className={s.button}
            disabled={!current}
            onClick={() => setPage(current - 1)}
            aria-label="Previous payments"
          >
            <ChevronLeft size={18} />
          </button>
          <button
            type="button"
            className={s.button}
            disabled={current >= total - 1}
            onClick={() => setPage(current + 1)}
            aria-label="Next payments"
          >
            <ChevronRight size={18} />
          </button>
        </div>
      )}
    </section>
  );
}

export default function Dashboard({ portal }: { portal: Portal }) {
  const [data, setData] = useState<PgSnapshot | null>(null),
    [review, setReview] = useState(false),
    [error, setError] = useState(''),
    [notice, setNotice] = useState('');
  const current = useRef<AbortController | null>(null);
  const api = portal === 'shop' ? '/api/shop/pg' : '/api/admin/pg';
  const load = useCallback(async () => {
    current.current?.abort();
    const ctrl = new AbortController();
    current.current = ctrl;
    setData(null);
    setNotice('');
    setError('');
    const timer = setTimeout(() => ctrl.abort(), 15000);
    try {
      const res = await fetch(api + (review ? '?review=1' : ''), {
        cache: 'no-store',
        credentials: 'same-origin',
        signal: ctrl.signal,
      });
      if (current.current !== ctrl) return;
      if (!res.ok) {
        setError(showProblem(res.status));
        return;
      }
      const next: PgSnapshot = await res.json();
      if (next.portal !== portal || next.review !== review || !Array.isArray(next.payments)) throw Error();
      if (current.current === ctrl) setData(next);
    } catch {
      if (current.current === ctrl) setError(showProblem(503));
    } finally {
      clearTimeout(timer);
    }
  }, [portal, api, review]);
  useEffect(() => {
    const clear = () => {
      current.current?.abort();
      current.current = null;
      setData(null);
      setNotice('');
    };
    const visible = () => {
      if (document.visibilityState === 'hidden') clear();
      else void load();
    };
    const restore = (event: PageTransitionEvent) => {
      if (event.persisted) visible();
    };
    visible();
    document.addEventListener('visibilitychange', visible);
    window.addEventListener('pagehide', clear);
    window.addEventListener('pageshow', restore);
    return () => {
      current.current?.abort();
      current.current = null;
      document.removeEventListener('visibilitychange', visible);
      window.removeEventListener('pagehide', clear);
      window.removeEventListener('pageshow', restore);
    };
  }, [load]);
  useEffect(() => {
    if (!data) return;
    const prev = document.title;
    document.title = `${data.brand} · PG Dashboard`;
    return () => {
      document.title = prev;
    };
  }, [data]);
  const home = PG_HOME[portal];
  if (!data || data.review !== review)
    return (
      <section className={s.panel} aria-label="PG Dashboard">
        <div className={s.card}>
          <h1>PG Dashboard</h1>
          {error ? (
            <>
              <p role="alert">{error}</p>
              <div className={s.actions}>
                <button type="button" className={s.button} onClick={() => void load()}>
                  <RefreshCw size={16} />
                  Retry
                </button>
                <a className={s.button} href={home}>
                  <ArrowLeft size={16} />
                  Back to subscriptions
                </a>
              </div>
            </>
          ) : (
            <p role="status">Checking your access…</p>
          )}
        </div>
      </section>
    );
  const owner = portal === 'shop';
  const orders = portal === 'admin' || !!data.shop?.active;
  const list = data.payments;
  const submitted = list.filter((p) => p.status === 'In review');
  const dueOrders = submitted.filter((p) => p.kind === 'order');
  const duePlans = submitted.filter((p) => p.kind === 'subscription');
  const settled = list.filter((p) => p.status === 'Confirmed');
  const orderRows = settled.filter((p) => p.kind === 'order');
  const subRows = settled.filter((p) => p.kind === 'subscription');
  const bill = owner ? 'Subscription paid' : portal === 'billing' ? 'Plan receipts' : 'Subscription receipts';
  return (
    <section className={s.panel} aria-label="PG Dashboard">
      <div className={s.hero}>
        <div>
          <div className={s.brand}>
            <WalletCards size={19} />
            <bdi>{data.brand}</bdi>
          </div>
          <h1>PG Dashboard</h1>
          <p>
            <bdi>{data.shop?.name || data.viewer}</bdi> · {titles[portal]}
            {data.shop && data.viewer !== titles.shop && (
              <>
                {' '}
                · <bdi>{data.viewer}</bdi>
              </>
            )}
          </p>
        </div>
        <div className={s.actions}>
          <button
            type="button"
            className={s.button}
            onClick={() => void load()}
            aria-label="Refresh payments"
          >
            <RefreshCw size={15} />
            Refresh
          </button>
          <EditName
            key={data.editVersion}
            snapshot={data}
            onSaved={(brand, editVersion) => {
              setData((old) => (old ? { ...old, brand, editVersion } : old));
              setNotice('Display name saved. Payment details are unchanged.');
            }}
          />
          <a className={s.primary} href={home}>
            {owner ? 'My subscription' : 'Manage subscriptions'}
            <ArrowRight size={16} />
          </a>
        </div>
      </div>
      {notice && (
        <p className={s.alert} role="status">
          {notice}
        </p>
      )}
      {owner && !orders && (
        <p className={s.alert}>
          <LockKeyhole size={16} />
          <span style={{ flex: '1 1 180px' }}>
            Order activity needs an active, approved shop and a current plan.{' '}
            <a href="/shop/recovery">Open recovery</a>
          </span>
        </p>
      )}
      <div className={s.tools}>
        <div className={s.tabs}>
          <button type="button" aria-pressed={!review} onClick={() => setReview(false)}>
            Latest
          </button>
          <button type="button" aria-pressed={review} onClick={() => setReview(true)}>
            In review
          </button>
        </div>
        <span>Updated {time(data.asOf)} IST</span>
      </div>
      <div className={s.stats}>
        {orders && !review && (
          <div className={s.card}>
            <h3>
              <FileText size={17} />
              {owner ? 'My shop receipts' : 'Shop receipts'}
            </h3>
            <strong>{money(sum(orderRows))}</strong>
            <small>
              {orderRows.length} confirmed · {owner ? 'paid to your shop' : 'paid to shops'}
            </small>
          </div>
        )}
        {!review && (
          <div className={s.card}>
            <h3>
              <CreditCard size={17} />
              {bill}
            </h3>
            <strong>{money(sum(subRows))}</strong>
            <small>{subRows.length} approved · paid to platform</small>
          </div>
        )}
        <div className={s.card}>
          <h3>
            <Clock3 size={17} />
            In review
          </h3>
          <strong>{submitted.length}</strong>
          <small>
            {orders && `Orders ${money(sum(dueOrders))} · `}Subscriptions {money(sum(duePlans))}
          </small>
        </div>
        {review && (
          <div className={s.card}>
            <h3>
              <ShieldCheck size={17} />
              Verification
            </h3>
            <p>
              {owner
                ? orders
                  ? 'Open an order to review it. Printly checks subscriptions.'
                  : 'Printly checks subscription reports. A report is not proof of payment.'
                : 'Review subscriptions in billing. Each shop verifies its own orders.'}{' '}
              {(!owner || orders) && 'Check the receiving bank independently.'}
            </p>
          </div>
        )}
      </div>
      <p className={s.caveat}>
        {review
          ? 'Reports are not proof of payment. Figures cover the latest submitted reports before search.'
          : 'Recent records only, before search. Amounts in review are unverified. These figures are not a bank balance.'}
      </p>
      <div className={s.layout}>
        <Feed data={data} />
        <aside className={s.side}>
          {owner && orders && (
            <section className={s.card}>
              <h3>
                <Store size={17} />
                Order receiver
              </h3>
              <bdi>{data.shop?.name}</bdi>
              <small>{data.shop?.upi || 'No UPI ID set'}</small>
              <div className={s.shortcuts}>
                <a href="/shop/settings">
                  Shop settings &amp; UPI <ArrowRight size={14} />
                </a>
                <a href="/shop">
                  Open orders <ArrowRight size={14} />
                </a>
              </div>
            </section>
          )}
          <section className={s.card}>
            <h3>
              <CreditCard size={17} />
              Subscription receiver
            </h3>
            <bdi>{data.platform.name || 'Not configured'}</bdi>
            <small>{data.platform.upi || 'No UPI ID set'}</small>
            {data.shop && (
              <p>
                {data.shop.access}
                {data.shop.expiry
                  ? ' · ' +
                    (Date.parse(data.shop.expiry) > Date.parse(data.asOf) ? 'Until ' : 'Expired ') +
                    time(data.shop.expiry, true)
                  : ''}
              </p>
            )}
            <div className={s.shortcuts}>
              <a href={home}>
                {owner ? 'Plans & renewals' : 'Pricing, UPI & reviews'} <ArrowRight size={14} />
              </a>
              {portal === 'admin' && (
                <a href="/admin/shops">
                  Shops &amp; KYC <ArrowRight size={14} />
                </a>
              )}
            </div>
          </section>
          <p>
            These are current settings. Always use the recipient shown on the original checkout for that
            payment.
          </p>
          <a
            className={s.demo}
            href={PRACTICE_URL}
            rel="noopener noreferrer"
            target="_blank"
            referrerPolicy="no-referrer"
          >
            Practice dashboard <ArrowUpRight size={14} />
          </a>
          <small>Separate demo · sample data only</small>
        </aside>
      </div>
    </section>
  );
}
