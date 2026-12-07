'use client';
import { useEffect, useRef, useState } from 'react';
import styles from './OrderAcceptedAnimation.module.css';

export function OrderAcceptedAnimation({ imageUrl, onDone }: { imageUrl?: string; onDone: () => void }) {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [sound, setSound] = useState<'playing' | 'muted' | 'blocked' | 'ended'>('ended');
  useEffect(() => {
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
    const audio = new Audio('/sounds/printer-feed.wav');
    audioRef.current = audio;
    audio.volume = 0.45;
    let disposed = false;
    audio.onended = () => { if (!disposed) setSound('ended'); };
    void audio.play()?.then(() => { if (!disposed) setSound('playing'); }).catch(() => { if (!disposed) setSound('blocked'); });
    return () => { disposed = true; audio.onended = null; audio.pause(); audioRef.current = null; };
  }, []);
  function toggleSound() {
    const audio = audioRef.current;
    if (!audio) return;
    if (sound === 'playing') { audio.muted = true; setSound('muted'); }
    else if (sound === 'muted') { audio.muted = false; setSound('playing'); }
    else if (sound === 'blocked') {
      // Never start a delayed printer noise after the paper has finished feeding.
      if (success) return;
      void audio.play()?.then(() => setSound('playing')).catch(() => setSound('blocked'));
    }
  }
  const [success, setSuccess] = useState(false);
  const [imageFailed, setImageFailed] = useState(false);
  useEffect(() => {
    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    const first = window.setTimeout(() => { setSuccess(true); audioRef.current?.pause(); setSound('ended'); }, reduced ? 0 : 2600);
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
    {!success && sound !== 'ended' && <button type="button" onClick={toggleSound} className={styles.skip} aria-label={sound === 'playing' ? 'Mute printer sound' : 'Play printer sound'}>{sound === 'playing' ? 'Mute sound' : 'Play printer sound'}</button>}
    <button type="button" onClick={() => { audioRef.current?.pause(); onDone(); }} className={styles.skip}>View tracking now →</button>
  </section>;
}
