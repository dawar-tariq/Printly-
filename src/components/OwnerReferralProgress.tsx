'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { ArrowRight } from 'lucide-react';
import styles from './ReferralPreview.module.css';

type Progress = { attributedShops: number; qualifiedShops: number };
export function OwnerReferralProgress() {
  const [data, setData] = useState<Progress | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    fetch('/api/shop/referral-progress', { signal: controller.signal, cache: 'no-store' })
      .then(async response => { if (!response.ok) throw new Error('unavailable'); return response.json(); })
      .then(setData).catch(() => { if (!controller.signal.aborted) setFailed(true); });
    return () => controller.abort();
  }, []);
  const next = data ? [10, 15, 20].find(n => n > data.qualifiedShops) : undefined;
  return <section className={styles.activity} aria-labelledby="activity-title">
    <div className={styles.activityHead}><div><p className={styles.eyebrow}>YOUR REFERRAL ACTIVITY</p><h1 id="activity-title">Your progress, at a glance.</h1><p>Real attribution data from the isolated test site.</p></div><span className={styles.exampleBadge}>TEST DATA ONLY</span></div>
    {failed ? <p role="alert" className="mt-6 text-sm">Could not load progress. Please refresh and try again.</p> : !data ? <p className="mt-6 text-sm">Loading referral activity…</p> : <div className={styles.activityStats}>
      <div><span>Attributed shops</span><strong>{data.attributedShops}</strong><p>Test signups using your referral code</p></div>
      <div><span>Currently qualified</span><strong>{data.qualifiedShops}</strong><p>Currently approved, with an owner login</p></div>
      <div><span>Next milestone</span><strong>{next ?? '—'}</strong><p>{next ? `${Math.max(0, next - data.qualifiedShops)} more qualifying shops` : 'All milestones reached'}</p></div>
    </div>}
    <div className={styles.activityFoot}><p>Test counts may change if shop approval changes. Rewards and payouts are not active or granted by this page.</p></div>
    <Link href="/refer" className={styles.activityLink}>How the referral programme works <ArrowRight size={15}/></Link>
  </section>;
}
