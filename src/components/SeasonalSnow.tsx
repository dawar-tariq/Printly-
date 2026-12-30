'use client';

import { useEffect, useRef, useState, type CSSProperties } from 'react';
import styles from './SeasonalSnow.module.css';

/** Decorative only: no canvas loop, network calls, or pointer interception. */
export function SeasonalSnow({ preview = false }: { preview?: boolean }) {
  const layer = useRef<HTMLDivElement>(null);
  const [enabled, setEnabled] = useState(false);
  useEffect(() => {
    let dismissed = false;
    try { dismissed = localStorage.getItem('printly:snow-hidden') === '1'; } catch { /* Storage is optional. */ }
    setEnabled(!dismissed);
  }, []);
  useEffect(() => {
    if (!enabled || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
    let frame = 0;
    let x = 0, y = 0;
    const update = () => {
      frame = 0;
      layer.current?.style.setProperty('--wind-x', `${x}px`);
      layer.current?.style.setProperty('--wind-y', `${y}px`);
    };
    const move = (event: PointerEvent) => {
      x = ((event.clientX / Math.max(1, window.innerWidth)) - .5) * 110;
      y = ((event.clientY / Math.max(1, window.innerHeight)) - .5) * 36;
      if (!frame) frame = requestAnimationFrame(update);
    };
    const reset = () => { x = 0; y = 0; if (!frame) frame = requestAnimationFrame(update); };
    window.addEventListener('pointermove', move, { passive: true });
    document.documentElement.addEventListener('pointerleave', reset);
    window.addEventListener('blur', reset);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('pointermove', move);
      document.documentElement.removeEventListener('pointerleave', reset);
      window.removeEventListener('blur', reset);
    };
  }, [enabled]);
  function toggle() {
    const next = !enabled;
    setEnabled(next);
    try { localStorage.setItem('printly:snow-hidden', next ? '0' : '1'); } catch { /* Still works for this visit. */ }
    window.dispatchEvent(new Event('printly:snow-change'));
  }
  return <>
    {enabled && <div ref={layer} aria-hidden="true" className={styles.snow} data-testid="seasonal-snow">
      {Array.from({ length: 32 }, (_, i) => <span key={i} className={styles.particle} style={{
        '--depth': `${.4 + (i % 5) * .18}`, '--left': `${(i * 37 + 11) % 100}%`, '--size': `${3 + i % 4}px`,
        '--duration': `${12 + i % 9}s`, '--delay': `${-((i * 7) % 23)}s`,
        '--drift': `${(i % 2 ? 1 : -1) * (18 + i % 30)}px`,
      } as CSSProperties}><span className={styles.flake} /></span>)}
    </div>}
    <button type="button" onClick={toggle} aria-pressed={enabled} className={styles.toggle}>
      <span aria-hidden="true">❄</span> {enabled ? 'Snow off' : 'Snow on'}{preview && <span className={styles.preview}> · Preview</span>}
    </button>
  </>;
}
