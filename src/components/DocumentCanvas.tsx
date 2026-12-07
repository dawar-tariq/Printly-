'use client';

import { useEffect, useRef, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { loadDocument, renderDocumentPage, type LoadedDocument } from '@/lib/document-client';
import { DragCrop } from '@/components/DragCrop';
import { EMPTY_EDIT, type CropMargins, type PageEdit } from '@/lib/document-shared';

export function useLoadedDocument(url: string, mime: string) {
  const [doc, setDoc] = useState<LoadedDocument | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    const controller = new AbortController();
    let loaded: LoadedDocument | null = null;
    let cancelled = false;
    setDoc(null); setError(null); setLoading(true);
    loadDocument(url, mime, controller.signal).then((result) => {
      if (cancelled) { result.destroy(); return; }
      loaded = result;
      setDoc(result);
    }).catch((err) => { if (!cancelled) setError(err instanceof Error ? err.message : 'Could not preview the file.'); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; controller.abort(); loaded?.destroy(); };
  }, [url, mime]);
  return { doc, loading, error };
}

export function DocumentCanvas({ doc, page, edit = EMPTY_EDIT, crop = false, onCropChange, disabled = false }: { doc: LoadedDocument; page: number; edit?: PageEdit; crop?: boolean; onCropChange?: (margins: CropMargins) => void; disabled?: boolean }) {
  const container = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let cancelled = false;
    setLoading(true); setError(null);
    renderDocumentPage(doc, page, edit).then((canvas) => {
      if (cancelled || !container.current) return;
      canvas.className = 'block h-auto w-full bg-white';
      canvas.setAttribute('role', 'img');
      canvas.setAttribute('aria-label', `Preview of page ${page}`);
      container.current.replaceChildren(canvas);
      setWidth(canvas.width);
    }).catch((err) => { if (!cancelled) setError(err instanceof Error ? err.message : 'Could not render this page.'); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  // Margins are an overlay only; changing them does not need a new render.
  }, [doc, page, edit.rotation]);

  return (
    <div className="rounded-2xl bg-neutral-100 p-3 sm:p-5">
      {error && <p role="alert" className="mb-2 text-sm text-red-700">{error}</p>}
      {loading && <div className="flex min-h-28 items-center justify-center gap-2 text-sm text-neutral-500" role="status"><Loader2 size={16} className="animate-spin" />Rendering page…</div>}
      <div className="relative mx-auto overflow-hidden bg-white shadow-sm" style={{ width: width ? `min(100%, ${width}px)` : '100%', display: loading || error ? 'none' : undefined }}>
        <div ref={container} />
        {crop && onCropChange && <DragCrop key={`${page}-${edit.rotation}`} margins={edit.margins} onChange={onCropChange} disabled={disabled} />}
      </div>
      {crop && <p className="mt-2 text-center text-xs text-neutral-600">Drag a corner to resize. Drag inside to move. Drag on the shaded photo to select a new area.</p>}
    </div>
  );
}
