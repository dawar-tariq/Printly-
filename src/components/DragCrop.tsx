'use client';

import { useRef, type PointerEvent } from 'react';
import type { CropMargins } from '@/lib/document-shared';
import { dragCrop, type CropHandle } from '@/lib/drag-crop';

type Gesture = { id: number; x: number; y: number; width: number; height: number; start: CropMargins; original: CropMargins; handle: CropHandle };
export function DragCrop({ margins, onChange, disabled = false }: { margins: CropMargins; onChange: (value: CropMargins) => void; disabled?: boolean }) {
  const surface = useRef<HTMLDivElement>(null);
  const gesture = useRef<Gesture | null>(null);
  function down(event: PointerEvent<HTMLDivElement>) {
    if (disabled || gesture.current || !event.isPrimary || event.button !== 0) return;
    const bounds = surface.current!.getBoundingClientRect();
    if (!bounds.width || !bounds.height) return;
    const target = event.target as HTMLElement;
    const handle = (target.closest('[data-handle]')?.getAttribute('data-handle') ?? 'draw') as CropHandle;
    const x = (event.clientX - bounds.left) / bounds.width * 100;
    const y = (event.clientY - bounds.top) / bounds.height * 100;
    gesture.current = { id: event.pointerId, x: event.clientX, y: event.clientY, width: bounds.width, height: bounds.height, original: { ...margins }, start: handle === 'draw' ? { left: x, top: y, right: 100 - x, bottom: 100 - y } : { ...margins }, handle };
    event.currentTarget.setPointerCapture(event.pointerId);
    event.preventDefault();
  }
  function move(event: PointerEvent<HTMLDivElement>) {
    const g = gesture.current;
    if (!g || g.id !== event.pointerId || disabled) return;
    onChange(dragCrop(g.start, g.handle, (event.clientX - g.x) / g.width * 100, (event.clientY - g.y) / g.height * 100));
  }
  const handles = ['nw', 'ne', 'sw', 'se'] as const;
  return <div ref={surface} data-testid="drag-crop" onPointerDown={down} onPointerMove={move}
    onPointerUp={(event) => { move(event); gesture.current = null; }}
    onPointerCancel={() => { const g = gesture.current; gesture.current = null; if (g) onChange(g.original); }}
    onLostPointerCapture={() => { gesture.current = null; }}
    className="absolute inset-0 select-none" style={{ touchAction: disabled ? 'auto' : 'none', pointerEvents: disabled ? 'none' : 'auto' }}>
    <div data-handle="move" className="absolute cursor-move border-2 border-white" style={{ left: `${margins.left}%`, right: `${margins.right}%`, top: `${margins.top}%`, bottom: `${margins.bottom}%`, boxShadow: '0 0 0 9999px rgba(0,0,0,.58)' }}>
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 grid grid-cols-3 grid-rows-3">{Array.from({ length: 9 }, (_, i) => <span key={i} className="border border-white/25" />)}</div>
      <button type="button" data-handle="move" aria-label="Move crop area" disabled={disabled}
        className="absolute inset-0 cursor-move focus-visible:outline focus-visible:outline-4 focus-visible:outline-orange-500"
        onKeyDown={(event) => {
          const dx = event.key === 'ArrowLeft' ? -1 : event.key === 'ArrowRight' ? 1 : 0;
          const dy = event.key === 'ArrowUp' ? -1 : event.key === 'ArrowDown' ? 1 : 0;
          if (dx || dy) { event.preventDefault(); onChange(dragCrop(margins, 'move', dx, dy)); }
        }} />
      {handles.map((handle) => <button key={handle} type="button" data-handle={handle} disabled={disabled} aria-label={`Resize crop ${ { nw: 'top left', ne: 'top right', sw: 'bottom left', se: 'bottom right' }[handle]}`}
        className="absolute z-[1] h-11 w-11 rounded-lg focus-visible:outline focus-visible:outline-4 focus-visible:outline-orange-500"
        style={{ [handle.includes('w') ? 'left' : 'right']: -12, [handle.includes('n') ? 'top' : 'bottom']: -12, cursor: handle === 'nw' || handle === 'se' ? 'nwse-resize' : 'nesw-resize' }}
        onKeyDown={(event) => {
          const dx = event.key === 'ArrowLeft' ? -1 : event.key === 'ArrowRight' ? 1 : 0;
          const dy = event.key === 'ArrowUp' ? -1 : event.key === 'ArrowDown' ? 1 : 0;
          if (dx || dy) { event.preventDefault(); onChange(dragCrop(margins, handle, dx, dy)); }
        }}><span aria-hidden="true" className="absolute h-5 w-5 border-white" style={{ [handle.includes('w') ? 'left' : 'right']: 10, [handle.includes('n') ? 'top' : 'bottom']: 10, borderTopWidth: handle.includes('n') ? 4 : 0, borderBottomWidth: handle.includes('s') ? 4 : 0, borderLeftWidth: handle.includes('w') ? 4 : 0, borderRightWidth: handle.includes('e') ? 4 : 0 }} /></button>)}
    </div>
  </div>;
}
