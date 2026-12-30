'use client';

import { useEffect, useRef, type CSSProperties } from 'react';
import styles from './SeasonalSnow.module.css';

/** Decorative only: no canvas loop, network calls, or pointer interception. */
export function SeasonalSnow() {
  const layer = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
    let frame = 0;
    let x = 0, y = 0;
    const update = () => {
      frame = 0;
      layer.current?.style.setProperty('--wind-x', `${x}px`);
      layer.current?.style.setProperty('--wind-y', `${y}px`);
    };
    const move = (event: PointerEvent) => {
      x = ((event.clientX / Math.max(1, window.innerWidth)) - .5) * 190;
      y = ((event.clientY / Math.max(1, window.innerHeight)) - .5) * 50;
      if (!frame) frame = requestAnimationFrame(update);
    };
    const reset = () => { x = 0; y = 0; if (!frame) frame = requestAnimationFrame(update); };
    window.addEventListener('pointermove', move, { passive: true });
    window.addEventListener('pointerdown', move, { passive: true });
    document.documentElement.addEventListener('pointerleave', reset);
    window.addEventListener('blur', reset);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerdown', move);
      document.documentElement.removeEventListener('pointerleave', reset);
      window.removeEventListener('blur', reset);
    };
  }, []);
  return <div ref={layer} aria-hidden="true" className={styles.snow} data-testid="seasonal-snow">
      {Array.from({ length: 56 }, (_, i) => <span key={i} className={styles.particle} style={{
        '--depth': `${.45 + (i % 5) * .2}`, '--left': `${(i * 37 + 11) % 100}%`, '--size': `${5 + i % 7}px`,
        '--duration': `${9 + i % 8}s`, '--delay': `${-(i + 1) * .73}s`,
        '--drift': `${(i % 2 ? 1 : -1) * (18 + i % 30)}px`,
      } as CSSProperties}><span className={styles.flake} /></span>)}
    </div>;
}
