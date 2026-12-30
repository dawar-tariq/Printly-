'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';
import styles from './SnowyCard.module.css';

/** Snow sits on the rim, never over credentials or controls. */
export function SnowyCard({ children, className, enabled = false }: { children: ReactNode; className?: string; enabled?: boolean }) {
  const [cleared, setCleared] = useState<Record<number, number>>({});
  const rim = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!enabled || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
    const timer = window.setInterval(() => {
      const now = Date.now();
      setCleared(previous => {
        const entries = Object.entries(previous).filter(([, until]) => until > now);
        return entries.length === Object.keys(previous).length ? previous : Object.fromEntries(entries);
      });
    }, 500);
    return () => window.clearInterval(timer);
  }, [enabled]);
  function brush(clientX: number) {
    const bounds = rim.current?.getBoundingClientRect();
    if (!bounds?.width) return;
    const cell = Math.max(0, Math.min(23, Math.floor((clientX - bounds.left) / bounds.width * 24)));
    setCleared(previous => {
      const next = { ...previous };
      for (let i = Math.max(0, cell - 2); i <= Math.min(23, cell + 2); i++) next[i] = Date.now() + 3500 + Math.abs(i - cell) * 200;
      return next;
    });
  }
  return <div className={`${styles.wrapper} ${className ?? ''}`}>
    {enabled && <div ref={rim} className={styles.rim} aria-hidden="true" data-testid="snow-rim"
      onPointerMove={event => brush(event.clientX)} onPointerDown={event => brush(event.clientX)}>
      {Array.from({length: 24}, (_, i) => <span key={i} data-cleared={!!cleared[i]} className={styles.mound} style={{height: `${9 + Math.sin(i * .73) * 2 + Math.sin(i * 1.31) * 1.5}px`}} />)}
    </div>}
    {children}
  </div>;
}
