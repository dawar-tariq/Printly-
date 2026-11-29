'use client';
import { useEffect, useState } from 'react';
import { ArrowUpRight, CalendarDays, IndianRupee, ShieldCheck, Store } from 'lucide-react';
import styles from './ProgrammeEarnings.module.css';

type RecordRow = { kind: 'affiliate' | 'owner'; recipient_id: string; recipient_email: string | null; referring_shop_id: string | null; earnings_count: number; earned_paise: number };
type Report = { records: RecordRow[]; hasMore: boolean; offset: number };
type Detail = { profile: { email: string | null; code: string; status?: string; shop_name?: string; referred_shops: number }; entries: { purchase_id: string; shop_name: string; term: string; payment_paise: number; commission_paise: number; rate_percent: number; recorded_at: string }[]; hasMore: boolean; offset: number };
// Only the two seeded QA recipients have illustrative, deliberately invalid UPI IDs.
const demoDetails: Record<string, { name: string; upi: string }> = {
  '05a74b20-10d2-4914-80b7-34ada3911f4b': { name: 'Asha (demo)', upi: 'asha@invalid.example' },
  '31b13800-d0c6-4eca-b5a3-35fa46f3a100': { name: 'Rahil (demo)', upi: 'rahil@invalid.example' },
};
const currentMonth = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit' }).format(new Date());
const money = (paise: number) => new Intl.NumberFormat('en-IN', { style:'currency', currency:'INR' }).format(paise / 100);
export function ProgrammeEarnings() {
  const [month, setMonth] = useState(currentMonth);
  const [offset, setOffset] = useState(0);
  const [report, setReport] = useState<Report | null>(null);
  const [error, setError] = useState(false);
  const [selected, setSelected] = useState<RecordRow | null>(null);
  const [detail, setDetail] = useState<Detail | null>(null);
  const [detailError, setDetailError] = useState(false);
  const [detailOffset, setDetailOffset] = useState(0);
  useEffect(() => {
    if (!selected) return;
    const controller = new AbortController();
    setDetail(null); setDetailError(false);
    const params = new URLSearchParams({ kind:selected.kind, recipient:selected.recipient_id, month, offset:String(detailOffset) });
    if (selected.referring_shop_id) params.set('shop', selected.referring_shop_id);
    fetch(`/api/admin/programme-earnings/detail?${params}`, { cache:'no-store', signal:controller.signal })
      .then(async r => { if (!r.ok) throw new Error('unavailable'); return r.json(); })
      .then(setDetail).catch(() => { if (!controller.signal.aborted) setDetailError(true); });
    return () => controller.abort();
  }, [selected, month, detailOffset]);
  useEffect(() => {
    if (!selected) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setSelected(null); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [selected]);
  useEffect(() => {
    const controller = new AbortController();
    setReport(null); setError(false);
    fetch(`/api/admin/programme-earnings?month=${encodeURIComponent(month)}&offset=${offset}`, { cache:'no-store', signal: controller.signal })
      .then(async r => { if (!r.ok) throw new Error('unavailable'); return r.json(); })
      .then(setReport).catch(() => { if (!controller.signal.aborted) setError(true); });
    return () => controller.abort();
  }, [month, offset]);
  return <div className={styles.page}>
    <div className={styles.banner}>ISOLATED TEST SITE <span>·</span> Real test ledger data, not live earnings</div>
    <header className={styles.header}><div><p className={styles.eyebrow}>PROGRAMME MANAGEMENT</p><h1>Rewards, made clear.</h1><p>Review affiliate and shop-owner earnings together. Payments are made manually outside Printly.</p></div><div className={styles.icon}><IndianRupee size={25}/></div></header>
    <div className={styles.cards}><div><span>Affiliate commission</span><strong>30%</strong><p>Each approved subscription, including renewals.</p></div><div><span>Owner bonus</span><strong>10%</strong><p>First approved payment after the 15-shop milestone.</p></div><div><span>Owner milestones</span><strong>10 / 20</strong><p>Six months at each milestone, 12 months total.</p></div></div>
    <section className={styles.report}><div className={styles.reportHead}><div><p className={styles.eyebrow}>MONTHLY REVIEW</p><h2>Recorded earnings</h2><p>Grouped by when earnings were recorded, in India time. Retroactive owner bonuses appear in the month they are booked.</p></div><label><CalendarDays size={17}/><span className="sr-only">Report month</span><input aria-label="Report month" type="month" min="2020-01" max="2099-12" value={month} onChange={e => { if (e.target.value) { setMonth(e.target.value); setOffset(0); } }}/></label></div>
      {error ? <p className={styles.message} role="alert">Could not load the report. Please refresh and try again.</p> : !report ? <p className={styles.message}>Loading earnings…</p> : report.records.length === 0 ? <p className={styles.message}>No earnings recorded for this month on the test site.</p> : <div className={styles.recipientList}>{report.records.map(r => <button type="button" className={styles.recipientRow} key={`${r.kind}-${r.recipient_id}-${r.referring_shop_id ?? ''}`} onClick={() => { setDetailOffset(0); setSelected(r); }}>
        <span className={styles.recipientIdentity}><span className={styles.avatar} aria-hidden="true">{(demoDetails[r.recipient_id]?.name ?? r.recipient_email ?? '?').charAt(0).toUpperCase()}</span><span><strong>{demoDetails[r.recipient_id]?.name ?? r.recipient_email ?? 'Email unavailable'}</strong><small>{r.recipient_email ?? 'Email unavailable'}</small><span className={styles.pill}>{r.kind === 'affiliate' ? 'Affiliate' : 'Shop owner'}</span></span></span>
        <span className={styles.rowInfo}><span className={styles.rowLabel}>Payment details</span><strong>{demoDetails[r.recipient_id]?.upi ?? 'Not collected'}</strong>{demoDetails[r.recipient_id] && <small>Fictional UPI — do not pay</small>}</span>
        <span className={styles.rowInfo}><span className={styles.rowLabel}>Commission entries</span><strong>{r.earnings_count}</strong></span>
        <span className={styles.rowAmount}><span className={styles.rowLabel}>Earned this month</span><strong>{money(r.earned_paise)}</strong><small>View details <ArrowUpRight size={13}/></small></span>
      </button>)}</div>}
      {report && (offset > 0 || report.hasMore) && <div className={styles.paging}><button disabled={offset === 0} onClick={() => setOffset(Math.max(0, offset-100))}>Previous</button><span>Page {Math.floor(offset/100)+1}</span><button disabled={!report.hasMore} onClick={() => setOffset(offset+100)}>Next</button></div>}
    </section>
    {selected && <div className={styles.overlay} onClick={() => setSelected(null)}><section role="dialog" aria-modal="true" aria-labelledby="recipient-detail-title" className={styles.dialog} onClick={e => e.stopPropagation()}>
      <div className={styles.dialogHead}><div><p className={styles.eyebrow}>TEST RECIPIENT DETAILS</p><h2 id="recipient-detail-title">{demoDetails[selected.recipient_id]?.name ?? selected.recipient_email ?? 'Recipient'}</h2><p>{selected.kind === 'affiliate' ? 'Affiliate' : 'Shop owner'} · {month}</p></div><button autoFocus className={styles.close} aria-label="Close details" onClick={() => setSelected(null)}>×</button></div>
      {detailError ? <p role="alert" className={styles.message}>Could not load details. Close and try again.</p> : !detail ? <p className={styles.message}>Loading details…</p> : <><div className={styles.dialogBody}>
        <div className={styles.summaryHero}><div><span>COMMISSION SUMMARY · {month}</span><strong>{money(selected.earned_paise)}</strong><p>Recorded earnings for this month</p></div><div className={styles.summaryMeta}><span>{selected.earnings_count} commission {selected.earnings_count === 1 ? 'entry' : 'entries'}</span><span>{detail.profile.referred_shops} referred {detail.profile.referred_shops === 1 ? 'shop' : 'shops'}</span></div></div>
        <section className={styles.profileSection} aria-label="Recipient information"><h3>Recipient information</h3><div className={styles.profileGrid}>
          <div><span>Email</span><strong>{detail.profile.email ?? 'Not available'}</strong></div><div><span>Referral code</span><strong>{detail.profile.code}</strong></div><div><span>{selected.kind === 'affiliate' ? 'Account status' : 'Referring shop'}</span><strong className={styles.statusText}>{detail.profile.status ?? detail.profile.shop_name ?? 'Not available'}</strong></div><div><span>Payment details</span><strong>{demoDetails[selected.recipient_id]?.upi ?? 'Not collected'}</strong>{demoDetails[selected.recipient_id] && <small>Fictional UPI — do not pay</small>}</div>
        </div></section>
        <div className={styles.detailTitle}><div><h3>Commission activity</h3><p>Each approved subscription and its calculated commission.</p></div><span>India time</span></div>
        {detail.entries.length === 0 ? <p className={styles.emptyEntries}>No entries in this month.</p> : <div className={styles.entryList}>{detail.entries.map(e => <article className={styles.entry} key={e.purchase_id}>
          <div className={styles.entryHeader}><div className={styles.entryShop}><span className={styles.shopIcon}><Store size={17}/></span><div><h4>{e.shop_name}</h4><p>{new Intl.DateTimeFormat('en-IN',{dateStyle:'medium',timeZone:'Asia/Kolkata'}).format(new Date(e.recorded_at))} · {e.term.replaceAll('_',' ')} subscription</p></div></div><div className={styles.entryEarned}><span>Commission</span><strong>{money(e.commission_paise)}</strong></div></div>
          <div className={styles.entryCalculation}><span>Subscription payment <strong>{money(e.payment_paise)}</strong></span><span className={styles.calculationSign}>×</span><span>Commission rate <strong>{e.rate_percent}%</strong></span><span className={styles.entryReference}>Purchase ID <strong>{e.purchase_id}</strong></span></div>
        </article>)}</div>}
      </div>
      {(detailOffset>0 || detail.hasMore) && <div className={styles.paging}><button disabled={!detailOffset} onClick={() => setDetailOffset(Math.max(0,detailOffset-50))}>Previous</button><span>Page {Math.floor(detailOffset/50)+1}</span><button disabled={!detail.hasMore} onClick={() => setDetailOffset(detailOffset+50)}>Next</button></div>}</>}
    </section></div>}
    <aside className={styles.note}><ShieldCheck size={20}/><p><strong>Manual payment, no payout workflow.</strong> This report does not initiate, record or confirm payments. Demo UPI IDs are fictional and cannot receive payments. Payment details are not collected yet. Test owner rewards need reconciliation and validation before launch; amounts here must not be used for real payments.</p></aside>
  </div>;
}
