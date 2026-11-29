'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { Logo } from '@/components/Logo';
import { BadgeIndianRupee, CircleDollarSign, Users, Wallet } from 'lucide-react';
import styles from './AffiliateDashboardPreview.module.css';

type Summary = { code:string; status:'active'|'suspended'; url:string; referredShops:number; earnedPaise:number; paidPaise:number; availablePaise:number };
const money = (paise:number) => `₹${(paise / 100).toLocaleString('en-IN', { minimumFractionDigits:2, maximumFractionDigits:2 })}`;
export function AffiliateDashboard() {
  const [data,setData]=useState<Summary|null>(null);
  const [message,setMessage]=useState('');
  useEffect(()=>{
    const controller=new AbortController();
    fetch('/api/affiliate/summary',{cache:'no-store',signal:controller.signal})
      .then(async r=>{ const body=await r.json(); if(!r.ok) throw new Error(body?.error?.message || 'Could not load activity.'); return body; })
      .then(setData).catch(e=>{if(!controller.signal.aborted) setMessage(e instanceof Error ? e.message : 'Could not load activity.');});
    return ()=>controller.abort();
  },[]);
  return <div className={styles.shell}><header className={styles.header}><Logo/><span className={styles.tag}>AFFILIATE WORKSPACE</span><Link href="/affiliate">About the programme</Link></header>
    <main className={styles.main}>
      <div className={styles.notice}><strong>Test site only.</strong> Figures are from test accounts and are not real earnings. Live commissions and payments are not active.</div>
      <div className={styles.welcome}><div><p className={styles.eyebrow}>YOUR AFFILIATE DASHBOARD</p><h1>See your impact.<br/><em>Celebrate your growth.</em></h1><p>Your test referrals and commission records, all in one place.</p></div></div>
      {message ? <section className={styles.card}><p role="alert">{message}</p><p><Link href="/affiliate/join">Sign in or join the test programme</Link></p></section> : !data ? <p>Loading your activity…</p> : <>
        {data.status==='suspended' && <div className={styles.notice}>Your test affiliate account is suspended. Contact an administrator.</div>}
        <section className={styles.stats} aria-label="Affiliate test summary">
          <article><span><Users size={17}/> Referred shops</span><strong>{data.referredShops}</strong><small>Attributed test shops</small></article>
          <article><span><CircleDollarSign size={17}/> Total earned</span><strong>{money(data.earnedPaise)}</strong><small>Test commissions</small></article>
          <article><span><Wallet size={17}/> Awaiting payout</span><strong>{money(data.availablePaise)}</strong><small>Test balance only</small></article>
          <article><span><BadgeIndianRupee size={17}/> Paid to you</span><strong>{money(data.paidPaise)}</strong><small>Recorded test payouts</small></article>
        </section>
        <div className={styles.grid}><section className={styles.card}><div className={styles.cardTitle}><div><p className={styles.eyebrow}>SHARE & GROW</p><h2>Your test referral link</h2></div></div><p>Test links work only with test shop applications and do not create live rewards.</p><div className={styles.placeholder}>{data.url}</div><small>Code: {data.code}</small></section>
        <section className={styles.card}><p className={styles.eyebrow}>GETTING PAID</p><h2>Manual payouts</h2><p>Bank and UPI details and real payout requests are not available yet. No funds move on the test site.</p></section></div>
      </>}
      <div className={styles.bottom}><Link href="/affiliate">Back to affiliate programme</Link><span>Test data only</span></div>
    </main>
  </div>;
}
