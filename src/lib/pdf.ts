/**
 * PDF.js wrapper. The legacy build is used because it supports older iPadOS Safari versions.
 * Documents are opened from the stored bytes; only visible pages are rendered (see PageCache).
 */
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs';
import workerUrl from 'pdfjs-dist/legacy/build/pdf.worker.min.mjs?url';
import type { PDFDocumentProxy, PDFPageProxy } from 'pdfjs-dist';

pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;

export type { PDFDocumentProxy, PDFPageProxy };

export async function openPdf(data: ArrayBuffer | Uint8Array): Promise<PDFDocumentProxy> {
  // PDF.js transfers the buffer to its worker: hand it a copy so the caller keeps its bytes.
  const bytes = data instanceof Uint8Array ? data.slice() : new Uint8Array(data.slice(0));
  return pdfjs.getDocument({ data: bytes, enableXfa: false }).promise;
}

/** Releases a document and its worker resources. */
export function closePdf(pdf: PDFDocumentProxy | null | undefined) {
  return pdf ? pdf.loadingTask.destroy().catch(() => {}) : Promise.resolve();
}

/** Page size in PDF points with the page rotation applied. */
export function pageSize(page: PDFPageProxy) {
  const vp = page.getViewport({ scale: 1 });
  return { w: vp.width, h: vp.height };
}

/**
 * Renders the part of a page between y0 and y1 (PDF points, top-down) into a canvas whose
 * CSS size is cssW × cssH. Pixel density follows the screen, capped so huge pages cannot
 * exhaust iPad memory.
 */
export async function renderRegion(
  page: PDFPageProxy, canvas: HTMLCanvasElement, cssW: number, y0: number, y1: number,
  signal?: { cancelled: boolean },
) {
  const base = page.getViewport({ scale: 1 });
  const scale = cssW / base.width;
  const dpr = Math.min(window.devicePixelRatio || 1, 3);
  const regionH = (y1 - y0) * scale;
  // Cap the backing store around 16 MP (Safari's canvas memory limit is per page/tab).
  const maxPixels = 16_000_000;
  let ratio = dpr;
  if (cssW * regionH * ratio * ratio > maxPixels) ratio = Math.sqrt(maxPixels / (cssW * regionH));
  const vp = page.getViewport({ scale: scale * ratio, offsetY: -y0 * scale * ratio });
  const off = document.createElement('canvas');
  off.width = Math.max(1, Math.round(cssW * ratio));
  off.height = Math.max(1, Math.round(regionH * ratio));
  const task = page.render({ canvas: off, canvasContext: off.getContext('2d')!, viewport: vp, background: 'white' });
  try {
    await task.promise;
  } catch (e) {
    if ((e as Error)?.name === 'RenderingCancelledException') return false;
    throw e;
  }
  if (signal?.cancelled) return false;
  // Swap in the finished bitmap in one go: no blank flash while turning pages.
  canvas.width = off.width;
  canvas.height = off.height;
  canvas.getContext('2d')!.drawImage(off, 0, 0);
  off.width = off.height = 0;
  return true;
}

/** First-page thumbnail as a JPEG blob. */
export async function thumbnail(pdf: PDFDocumentProxy, width = 360): Promise<Blob | null> {
  try {
    const page = await pdf.getPage(1);
    const base = page.getViewport({ scale: 1 });
    const vp = page.getViewport({ scale: width / base.width });
    const c = document.createElement('canvas');
    c.width = Math.round(vp.width);
    c.height = Math.round(vp.height);
    await page.render({ canvas: c, canvasContext: c.getContext('2d')!, viewport: vp, background: 'white' }).promise;
    const blob = await new Promise<Blob | null>((r) => c.toBlob(r, 'image/jpeg', 0.82));
    c.width = c.height = 0;
    return blob;
  } catch {
    return null;
  }
}

/** Title / Author from the PDF metadata, when present. */
export async function pdfInfo(pdf: PDFDocumentProxy) {
  try {
    const { info } = (await pdf.getMetadata()) as { info?: Record<string, unknown> };
    const str = (v: unknown) => (typeof v === 'string' ? v.trim() : '');
    return { title: str(info?.Title), author: str(info?.Author) };
  } catch {
    return { title: '', author: '' };
  }
}
