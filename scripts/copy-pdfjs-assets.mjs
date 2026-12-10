/**
 * Copies the PDF.js runtime assets into public/pdfjs/ (served and precached with the app):
 *  - wasm/            JBIG2 and JPEG 2000 image decoders (scanned scores!) and colour management
 *  - standard_fonts/  the 14 standard PDF fonts, for PDFs that don't embed them
 *  - cmaps/           character maps for CJK and other non-Latin text
 *  - iccs/            colour profiles
 * Without these, pages whose images use JBIG2 / JPEG 2000 render blank.
 */
import { cpSync, rmSync, mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const src = fileURLToPath(new URL('../node_modules/pdfjs-dist/', import.meta.url));
const dst = fileURLToPath(new URL('../public/pdfjs/', import.meta.url));
rmSync(dst, { recursive: true, force: true });
mkdirSync(dst, { recursive: true });
for (const dir of ['wasm', 'standard_fonts', 'cmaps', 'iccs']) {
  // quickjs is only for PDF form scripting, which Classico doesn't run.
  cpSync(src + dir, dst + dir, { recursive: true, filter: (p) => !/quickjs/i.test(p) });
}
console.log('PDF.js assets copied to public/pdfjs/');
