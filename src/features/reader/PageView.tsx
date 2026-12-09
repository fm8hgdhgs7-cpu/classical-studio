import { useEffect, useRef, useState } from 'react';
import { renderRegion, type PDFDocumentProxy, type PDFPageProxy } from '@/lib/pdf';
import { InkLayer } from '@/features/annotate/InkLayer';
import type { Segment } from './frames';

/**
 * One page segment fitted into a box: the PDF raster plus its annotation layer.
 * Aspect ratio is always preserved.
 */
export function PageView({ pdf, seg, boxW, boxH, align = 'center' }: { pdf: PDFDocumentProxy; seg: Segment; boxW: number; boxH: number; align?: 'center' | 'left' | 'right' }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [page, setPage] = useState<PDFPageProxy | null>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let alive = true;
    pdf.getPage(seg.page).then((p) => { if (alive) setPage(p); }).catch(() => {});
    return () => { alive = false; };
  }, [pdf, seg.page]);

  const vp = page?.getViewport({ scale: 1 });
  const pw = vp?.width ?? 595, ph = vp?.height ?? 842;
  const y0 = seg.y0 * ph, y1 = seg.y1 * ph;
  const scale = Math.max(0.05, Math.min(boxW / pw, boxH / (y1 - y0)));
  const cssW = Math.floor(pw * scale), cssH = Math.floor((y1 - y0) * scale);

  useEffect(() => {
    if (!page || !canvas.current || boxW < 10) return;
    const signal = { cancelled: false };
    // Debounce while the window is being resized / rotated.
    const t = setTimeout(() => {
      renderRegion(page, canvas.current!, cssW, y0, y1, signal).then((ok) => { if (ok) setReady(true); }).catch((e) => console.error(e));
    }, ready ? 120 : 0);
    return () => { signal.cancelled = true; clearTimeout(t); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [page, cssW, y0, y1]);

  useEffect(() => () => { if (canvas.current) canvas.current.width = canvas.current.height = 0; }, []);

  return (
    <div className="flex h-full w-full items-center" style={{ justifyContent: align === 'left' ? 'flex-start' : align === 'right' ? 'flex-end' : 'center' }}>
      <div className="relative bg-white shadow-[0_2px_18px_rgba(0,0,0,.10),0_0_0_.5px_rgba(0,0,0,.06)]" style={{ width: cssW, height: cssH }}>
        <canvas ref={canvas} className="absolute inset-0 transition-opacity duration-150" style={{ width: cssW, height: cssH, opacity: ready ? 1 : 0 }} />
        <InkLayer page={seg.page} y0={y0} scale={scale} cssW={cssW} cssH={cssH} />
      </div>
    </div>
  );
}
