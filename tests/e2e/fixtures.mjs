// Generates score-like PDFs (staves, notes, title) and a WAV tone for the tuner test.
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import { writeFileSync, mkdirSync } from 'node:fs';

export async function makeScore(path, { title, composer, pages = 6 }) {
  const doc = await PDFDocument.create();
  doc.setTitle(title);
  doc.setAuthor(composer);
  const font = await doc.embedFont(StandardFonts.TimesRoman);
  const bold = await doc.embedFont(StandardFonts.TimesRomanBold);
  for (let p = 1; p <= pages; p++) {
    const page = doc.addPage([595.28, 841.89]); // A4
    if (p === 1) {
      page.drawText(title, { x: 595.28 / 2 - bold.widthOfTextAtSize(title, 22) / 2, y: 790, size: 22, font: bold });
      page.drawText(composer, { x: 470, y: 765, size: 13, font });
    }
    for (let s = 0; s < 10; s++) {
      const top = (p === 1 ? 730 : 790) - s * 72;
      if (top < 60) break;
      for (let l = 0; l < 5; l++) page.drawLine({ start: { x: 50, y: top - l * 7 }, end: { x: 545, y: top - l * 7 }, thickness: 0.6 });
      page.drawText('𝄞'.length ? 'G' : '', { x: 54, y: top - 24, size: 22, font: bold });
      for (let n = 0; n < 16; n++) {
        const x = 90 + n * 28, y = top - 28 + ((n * 7 + s * 3 + p) % 9) * 3.5;
        page.drawEllipse({ x, y, xScale: 4.2, yScale: 3.1, color: rgb(0, 0, 0) });
        page.drawLine({ start: { x: x + 4, y }, end: { x: x + 4, y: y + 22 }, thickness: 0.9 });
      }
      page.drawText(`${p}.${s + 1}`, { x: 30, y: top - 18, size: 7, font });
    }
    page.drawText(String(p), { x: 290, y: 30, size: 11, font });
  }
  writeFileSync(path, await doc.save());
}

export function makeTone(path, freq, seconds = 30, sr = 48000) {
  const n = sr * seconds;
  const buf = Buffer.alloc(44 + n * 2);
  buf.write('RIFF', 0); buf.writeUInt32LE(36 + n * 2, 4); buf.write('WAVE', 8);
  buf.write('fmt ', 12); buf.writeUInt32LE(16, 16); buf.writeUInt16LE(1, 20); buf.writeUInt16LE(1, 22);
  buf.writeUInt32LE(sr, 24); buf.writeUInt32LE(sr * 2, 28); buf.writeUInt16LE(2, 32); buf.writeUInt16LE(16, 34);
  buf.write('data', 36); buf.writeUInt32LE(n * 2, 40);
  for (let i = 0; i < n; i++) {
    // Horn-like: harmonics, weak fundamental.
    const t = i / sr;
    const v = 0.25 * Math.sin(2 * Math.PI * freq * t) + 0.5 * Math.sin(4 * Math.PI * freq * t) + 0.3 * Math.sin(6 * Math.PI * freq * t) + 0.15 * Math.sin(8 * Math.PI * freq * t);
    buf.writeInt16LE(Math.round(v * 0.5 * 32767), 44 + i * 2);
  }
  writeFileSync(path, buf);
}

export async function makeFixtures(dir) {
  mkdirSync(dir, { recursive: true });
  await makeScore(`${dir}/Mozart - Horn Concerto No 4.pdf`, { title: 'Horn Concerto No. 4', composer: 'W. A. Mozart', pages: 6 });
  await makeScore(`${dir}/Kopprasch - 60 Etudes.pdf`, { title: '60 Etudes op. 6', composer: 'Kopprasch', pages: 3 });
  await makeScore(`${dir}/Strauss Ein Heldenleben excerpt.pdf`, { title: 'Ein Heldenleben', composer: 'R. Strauss', pages: 2 });
  makeTone(`${dir}/a442.wav`, 442);
}
