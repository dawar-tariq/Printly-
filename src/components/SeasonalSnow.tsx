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
      x = ((event.clientX / Math.max(1, window.innerWidth)) - .5) * 70;
      y = ((event.clientY / Math.max(1, window.innerHeight)) - .5) * 12;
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
      {Array.from({ length: 56 }, (_, i) => {
        // Independent, deterministic variation: no synchronised rows or sticker shapes.
        const depth = .25 + ((i * 17) % 29) / 38;
        const duration = 24 - depth * 13 + (i * 7 % 5);
        return <span key={i} className={styles.particle} style={{
          '--depth': `${depth}`, '--left': `${(i * 37 + 11) % 100}%`,
          '--size': `${2 + depth * 5}px`, '--opacity': `${.32 + depth * .5}`,
          '--blur': `${depth > .85 ? .65 : .1}px`,
          '--duration': `${duration}s`, '--delay': `${-duration * ((i * 13 + 3) % 57) / 57}s`,
          '--drift': `${18 + depth * 45}px`, '--sway': `${8 + (i * 7 % 19)}px`,
          '--sway-duration': `${3 + (i * 11 % 17) / 4}s`, '--sway-delay': `${-i * .61}s`,
        } as CSSProperties}><span className={styles.fall}><span className={styles.flake} /></span></span>;
      })}
    </div>;
}
