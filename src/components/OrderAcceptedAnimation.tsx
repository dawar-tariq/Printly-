'use client';
import { useEffect, useState } from 'react';
import styles from './OrderAcceptedAnimation.module.css';

export function OrderAcceptedAnimation({ imageUrl, onDone }: { imageUrl?: string; onDone: () => void }) {
  const [success, setSuccess] = useState(false);
  const [imageFailed, setImageFailed] = useState(false);
  useEffect(() => {
    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    const first = window.setTimeout(() => setSuccess(true), reduced ? 0 : 2600);
    const end = window.setTimeout(onDone, reduced ? 1600 : 4200);
    return () => { window.clearTimeout(first); window.clearTimeout(end); };
  }, [onDone]);
  return <section className={styles.stage} aria-label="Order acceptance" role="region">
    <div className={styles.glow} aria-hidden="true" />
    <div className={styles.printer} aria-hidden="true">
      <div className={styles.back} /><div className={styles.body}><span className={styles.light}/><span className={styles.brand}>printly.</span></div>
      <div className={styles.slot} />
      <div className={styles.paper}>
        {imageUrl && !imageFailed ? <img src={imageUrl} alt="" referrerPolicy="no-referrer" onError={()=>setImageFailed(true)}/> : <div className={styles.document}><span/><span/><span/><span/><span/></div>}
      </div>
    </div>
    <div className={`${styles.check} ${success ? styles.visible : ''}`} aria-hidden="true">✓</div>
    <div className={styles.copy} role="status" aria-live="polite"><h2>{success ? 'Order accepted!' : 'Your order is in good hands.'}</h2><p>{success ? 'Opening your order tracking…' : 'The shop has confirmed your order.'}</p></div>
    <p className={styles.note}>This animation celebrates acceptance. Follow tracking for the actual printing status.</p>
    <button type="button" onClick={onDone} className={styles.skip}>View tracking now →</button>
  </section>;
}
