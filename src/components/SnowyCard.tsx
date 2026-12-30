'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';
import styles from './SnowyCard.module.css';

/** Snow sits on the rim, never over credentials or controls. */
export function SnowyCard({ children, className, enabled = false }: { children: ReactNode; className?: string; enabled?: boolean }) {
  const [visible, setVisible] = useState(false);
  const [cleared, setCleared] = useState<Record<number, number>>({});
  const rim = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!enabled) return;
    const sync = () => {
      let hidden = false;
      try { hidden = localStorage.getItem('printly:snow-hidden') === '1'; } catch { /* Optional storage. */ }
      setVisible(!hidden);
    };
    sync();
    window.addEventListener('printly:snow-change', sync);
    window.addEventListener('storage', sync);
    return () => { window.removeEventListener('printly:snow-change', sync); window.removeEventListener('storage', sync); };
  }, [enabled]);
  useEffect(() => {
    if (!visible) return;
    const timer = window.setInterval(() => {
      const now = Date.now();
      setCleared(previous => {
        const entries = Object.entries(previous).filter(([, until]) => until > now);
        return entries.length === Object.keys(previous).length ? previous : Object.fromEntries(entries);
      });
    }, 500);
    return () => window.clearInterval(timer);
  }, [visible]);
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
    {enabled && visible && <div ref={rim} className={styles.rim} aria-hidden="true" data-testid="snow-rim"
      onPointerMove={event => brush(event.clientX)} onPointerDown={event => brush(event.clientX)}>
      {Array.from({length: 24}, (_, i) => <span key={i} data-cleared={!!cleared[i]} className={styles.mound} style={{height: `${12 + (i * 7 % 13)}px`}} />)}
    </div>}
    {children}
  </div>;
}
