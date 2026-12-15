'use client';
import { useEffect, useState } from 'react';
import { cleanName, DEFAULT_BRAND, pgUiOn } from '@/lib/printly-pay/shared';
// Decoration only. This never feeds pn, pa, am, tr, shop identity or payment state.
export function CheckoutName() {
  const [name, setName] = useState(DEFAULT_BRAND);
  useEffect(() => {
    if (!pgUiOn()) return;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);
    void fetch('/api/printly-pay/brand', {
      credentials: 'omit',
      cache: 'no-store',
      signal: controller.signal,
    })
      .then(async (res) => {
        if (!res.ok) return;
        const next = cleanName((await res.json()).name);
        if (next && !controller.signal.aborted) setName(next);
      })
      .catch(() => {})
      .finally(() => clearTimeout(timer));
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, []);
  return <bdi style={{ minWidth: 0, overflowWrap: 'anywhere', lineHeight: 1.3 }}>{name}</bdi>;
}
