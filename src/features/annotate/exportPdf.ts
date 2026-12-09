/**
 * Flattened export: the original PDF with the annotation layer drawn as vector paths.
 * The original file in the library is never modified. The editable annotation data is
 * embedded as an attachment (classico-annotations.json) so nothing is lost.
 */
import { BlendMode, PDFDocument, rgb } from 'pdf-lib';
import { closePdf, openPdf } from '@/lib/pdf';
import type { Doc } from '@/lib/types';
import { getFileBlob } from '@/store/library';
import { readDocInk } from './inkStore';
import { HIGHLIGHT_ALPHA, outline, outlineSvg, strokeColor } from './geometry';

const hex = (h: string) => rgb(parseInt(h.slice(1, 3), 16) / 255, parseInt(h.slice(3, 5), 16) / 255, parseInt(h.slice(5, 7), 16) / 255);

export async function exportAnnotatedPdf(doc: Doc): Promise<Blob> {
  const blob = await getFileBlob(doc.fileId);
  if (!blob) throw new Error('missing file');
  const bytes = new Uint8Array(await blob.arrayBuffer());
  const inks = await readDocInk(doc.id);
  const out = await PDFDocument.load(bytes, { ignoreEncryption: true });
  const viewer = await openPdf(bytes);
  try {
    const pages = out.getPages();
    for (const ink of inks) {
      const page = pages[ink.page - 1];
      if (!page) continue;
      // PDF.js viewport at scale 1 = the coordinate space the strokes were drawn in.
      const vp = (await viewer.getPage(ink.page)).getViewport({ scale: 1 });
      const map = (x: number, y: number): [number, number] => {
        const [px, py] = vp.convertToPdfPoint(x, y) as [number, number];
        return [px, -py]; // drawSvgPath flips the y axis around the origin
      };
      // Highlighter first, so pen ink stays on top (as on screen).
      const strokes = [...ink.strokes].sort((a, b) => (a.tool === b.tool ? 0 : a.tool === 'highlighter' ? -1 : 1));
      for (const s of strokes) {
        const d = outlineSvg(outline(s), map);
        if (!d) continue;
        page.drawSvgPath(d, {
          x: 0, y: 0, color: hex(strokeColor(s.tool, s.color)), borderWidth: 0,
          opacity: s.tool === 'highlighter' ? HIGHLIGHT_ALPHA : 1,
          blendMode: s.tool === 'highlighter' ? BlendMode.Multiply : BlendMode.Normal,
        });
      }
    }
  } finally {
    await closePdf(viewer);
  }
  const data = { format: 'classico-annotations', version: 1, document: { name: doc.name, title: doc.title, composer: doc.composer }, pages: inks.map((p) => ({ page: p.page, strokes: p.strokes })) };
  await out.attach(new TextEncoder().encode(JSON.stringify(data)), 'classico-annotations.json', { mimeType: 'application/json', description: 'Classico editable annotations' });
  out.setProducer('Classico');
  const saved = await out.save();
  return new Blob([saved as BlobPart], { type: 'application/pdf' });
}
