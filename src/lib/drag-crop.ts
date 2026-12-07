import type { CropMargins } from './document-shared';
export type CropHandle = 'nw' | 'ne' | 'sw' | 'se' | 'move' | 'draw';
const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
/** Percent coordinates remain independent of screen size and PDF/image rotation. */
export function dragCrop(start: CropMargins, handle: CropHandle, dx: number, dy: number): CropMargins {
  if (!Number.isFinite(dx) || !Number.isFinite(dy)) return { ...start };
  let l = start.left, r = 100 - start.right, t = start.top, b = 100 - start.bottom;
  if (handle === 'move') {
    const x = clamp(dx, -l, 100-r), y = clamp(dy, -t, 100-b);
    l += x; r += x; t += y; b += y;
  } else if (handle === 'draw') {
    const x = clamp(l + dx, 0, 100), y = clamp(t + dy, 0, 100);
    l = clamp(Math.min(start.left, x), 0, 95); r = clamp(Math.max(start.left, x), l+5, 100);
    t = clamp(Math.min(start.top, y), 0, 95); b = clamp(Math.max(start.top, y), t+5, 100);
  } else {
    if (handle.includes('w')) l = clamp(l+dx, 0, r-5);
    if (handle.includes('e')) r = clamp(r+dx, l+5, 100);
    if (handle.includes('n')) t = clamp(t+dy, 0, b-5);
    if (handle.includes('s')) b = clamp(b+dy, t+5, 100);
  }
  return { left: l, right: 100-r, top: t, bottom: 100-b };
}
