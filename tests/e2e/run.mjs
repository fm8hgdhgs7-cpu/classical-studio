/**
 * End-to-end acceptance test in Chromium at iPad Pro landscape size (1366 × 1024, touch).
 * Usage: npm run build && npm run test:e2e   (starts `vite preview` itself)
 * Screenshots go to tests/e2e/out/.
 */
import { spawn, execSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { mkdirSync, readFileSync, existsSync } from 'node:fs';
import { PDFDocument, PDFName } from 'pdf-lib';
import { makeFixtures } from './fixtures.mjs';

// Playwright is preinstalled globally in CI/dev containers; fall back to a local install.
const require = createRequire(import.meta.url);
let chromium;
try { ({ chromium } = require('playwright')); }
catch { ({ chromium } = require(`${execSync('npm root -g').toString().trim()}/playwright`)); }

const OUT = new URL('./out/', import.meta.url).pathname;
const FX = `${OUT}fixtures`;
mkdirSync(OUT, { recursive: true });
await makeFixtures(FX);

const PORT = 4183;
const server = spawn('npx', ['vite', 'preview', '--port', String(PORT), '--strictPort'], { stdio: 'pipe' });
await new Promise((r) => { server.stdout.on('data', (d) => { if (String(d).includes(String(PORT))) r(); }); setTimeout(r, 8000); });
const URL_ = `http://localhost:${PORT}/`;

const results = [];
let failed = 0;
async function step(name, fn) {
  try { await fn(); results.push(`  ✓ ${name}`); console.log(`  ✓ ${name}`); }
  catch (e) { failed++; const m = `  ✗ ${name}\n      ${String(e?.message ?? e).split('\n').filter(Boolean).slice(0, 3).join('\n      ')}`; results.push(m); console.log(m); await page.screenshot({ path: `${OUT}fail-${failed}.png` }).catch(() => {}); }
}
const assert = (c, msg) => { if (!c) throw new Error(msg); };

const browser = await chromium.launch({
  args: ['--autoplay-policy=no-user-gesture-required', '--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', `--use-file-for-fake-audio-capture=${FX}/a442.wav`],
});
const ctx = await browser.newContext({ viewport: { width: 1366, height: 1024 }, deviceScaleFactor: 1, hasTouch: true, acceptDownloads: true, permissions: ['microphone'] });
const page = await ctx.newPage();
page.setDefaultTimeout(6000);
const errors = [];
page.on('pageerror', (e) => errors.push(String(e)));
page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push(m.text()); });
const shot = (n) => page.screenshot({ path: `${OUT}${n}.png` });
const idb = (fn, arg) => page.evaluate(([src, a]) => new Promise((res, rej) => {
  const r = indexedDB.open('classico');
  r.onsuccess = () => { const db = r.result; new Function('db', 'arg', 'res', 'rej', src)(db, a, res, rej); };
  r.onerror = () => rej(r.error);
}), [fn, arg]);
const getAll = (store) => idb(`const q = db.transaction(arg).objectStore(arg).getAll(); q.onsuccess = () => res(q.result); q.onerror = () => rej(q.error);`, store);
const dlgFolder = (name) => page.getByRole('dialog').getByRole('button').filter({ has: page.getByText(name, { exact: true }) }).first();
const openFolder = (name) => page.locator('[data-item-kind=folder]').filter({ has: page.getByText(name, { exact: true }) }).getByRole('button', { name, exact: true }).first().click();

await page.goto(URL_);
await page.waitForSelector('text=Folders, text=Cartelle', { timeout: 15000 }).catch(() => {});
// Run the suite in English regardless of the machine locale.
await page.evaluate(() => window.__classico.useSettings.getState().set({ lang: 'en' }));
await page.waitForTimeout(300);

console.log('Library');
await step('default folders are created on first launch', async () => {
  for (const n of ['Technical Studies', 'Repertoire', 'Auditions', 'Orchestra']) assert(await page.getByText(n, { exact: true }).first().isVisible(), `missing ${n}`);
});

await step('import PDFs (Files picker)', async () => {
  await page.getByRole('button', { name: 'Library', exact: true }).click();
  const chooser = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: 'Import PDF' }).first().click();
  await (await chooser).setFiles([`${FX}/Mozart - Horn Concerto No 4.pdf`, `${FX}/Kopprasch - 60 Etudes.pdf`, `${FX}/Strauss Ein Heldenleben excerpt.pdf`]);
  await page.getByText('Imported 3 documents').waitFor({ timeout: 15000 });
  const docs = await getAll('docs');
  assert(docs.length === 3, `docs=${docs.length}`);
  const moz = docs.find((d) => d.name.startsWith('Mozart'));
  assert(moz.composer === 'W. A. Mozart' && moz.pageCount === 6, `metadata ${moz.composer} ${moz.pageCount}`);
  await shot('01-library');
});

await step('create a folder with colour and emoji', async () => {
  await page.getByRole('button', { name: 'New folder' }).first().click();
  await page.getByLabel('Folder name').fill('Mozart concertos');
  await page.getByRole('button', { name: 'Purple' }).click();
  await page.getByRole('button', { name: '🎺' }).click();
  await shot('02-folder-sheet');
  await page.getByRole('button', { name: 'Create' }).click();
  const f = (await getAll('folders')).find((x) => x.name === 'Mozart concertos');
  assert(f && f.color === 'purple' && f.emoji === '🎺', JSON.stringify(f));
});

await step('rename a folder and change its colour', async () => {
  await page.locator('[data-item-kind=folder]', { hasText: 'Mozart concertos' }).getByRole('button', { name: 'More' }).click();
  await page.getByRole('menuitem', { name: 'Edit folder' }).click();
  await page.getByLabel('Folder name').fill('Mozart');
  await page.getByRole('button', { name: 'Green' }).click();
  await page.getByRole('button', { name: 'Save' }).click();
  const f = (await getAll('folders')).find((x) => x.name === 'Mozart');
  assert(f?.color === 'green', 'not renamed');
});

await step('rename a PDF', async () => {
  await page.locator('[data-item-kind=doc]', { hasText: 'Kopprasch' }).getByRole('button', { name: 'More' }).click();
  await page.getByRole('menuitem', { name: 'Rename & details' }).click();
  await page.getByLabel('Document name').fill('Kopprasch 60 Studies');
  await page.getByRole('button', { name: 'Save' }).click();
  assert((await getAll('docs')).some((d) => d.name === 'Kopprasch 60 Studies'), 'rename failed');
});

await step('move a PDF into a folder (Move sheet)', async () => {
  await page.locator('[data-item-kind=doc]', { hasText: 'Mozart - Horn' }).getByRole('button', { name: 'More' }).click();
  await page.getByRole('menuitem', { name: 'Move' }).click();
  await dlgFolder('Mozart').click();
  await page.getByRole('button', { name: 'Move here' }).click();
  const folder = (await getAll('folders')).find((x) => x.name === 'Mozart');
  const doc = (await getAll('docs')).find((d) => d.name.startsWith('Mozart - Horn'));
  assert(doc.folderId === folder.id, 'not moved');
});

await step('drag a PDF onto a folder (long-press drag & drop)', async () => {
  const src = page.locator('[data-item-kind=doc]', { hasText: 'Strauss' });
  const dst = page.locator('[data-item-kind=folder]', { hasText: 'Orchestra' });
  const a = await src.boundingBox(), b = await dst.boundingBox();
  await page.mouse.move(a.x + a.width / 2, a.y + 60);
  await page.mouse.down();
  await page.mouse.move(a.x + a.width / 2 + 20, a.y + 80, { steps: 4 });
  await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2 - 10, { steps: 10 });
  await page.mouse.up();
  const folder = (await getAll('folders')).find((x) => x.name === 'Orchestra');
  const doc = (await getAll('docs')).find((d) => d.name.startsWith('Strauss'));
  assert(doc.folderId === folder.id, 'drag-drop move failed');
});

await step('select multiple PDFs and move them together', async () => {
  // Bring the two moved docs back to the library root via multi-select from the root is not possible;
  // instead select inside Orchestra after duplicating.
  await openFolder('Orchestra');
  await page.locator('[data-item-kind=doc]', { hasText: 'Strauss' }).getByRole('button', { name: 'More' }).click();
  await page.getByRole('menuitem', { name: 'Duplicate' }).click();
  await page.getByText('Document duplicated').waitFor();
  await page.getByRole('button', { name: 'Select', exact: true }).click();
  await page.getByRole('button', { name: 'Select all' }).click();
  await shot('03-multiselect');
  await page.getByRole('button', { name: 'Move', exact: true }).click();
  await dlgFolder('Auditions').click();
  await page.getByRole('button', { name: 'Move here' }).click();
  const aud = (await getAll('folders')).find((x) => x.name === 'Auditions');
  const n = (await getAll('docs')).filter((d) => d.folderId === aud.id && !d.deleted).length;
  assert(n === 2, `moved ${n}`);
});

await step('delete multiple PDFs, then undo', async () => {
  await page.getByRole('button', { name: 'Library', exact: true }).first().click();
  await openFolder('Auditions');
  await page.getByRole('button', { name: 'Select', exact: true }).click();
  await page.getByRole('button', { name: 'Select all' }).click();
  await page.getByRole('button', { name: 'Delete', exact: true }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Delete' }).click();
  assert((await getAll('docs')).filter((d) => d.deleted).length === 2, 'not deleted');
  await page.getByRole('button', { name: 'Undo' }).click();
  await page.waitForTimeout(200);
  assert((await getAll('docs')).filter((d) => d.deleted).length === 0, 'undo failed');
});

await step('global search for a composer shows the folder location', async () => {
  await page.getByRole('button', { name: 'Search', exact: true }).click();
  await page.getByRole('searchbox').fill('mozart');
  await page.getByText('Mozart - Horn Concerto No 4').waitFor();
  assert(await page.getByText('Mozart', { exact: true }).count() >= 1, 'location missing');
  await shot('04-search');
  await page.getByRole('searchbox').fill('strauss');
  await page.getByText('Strauss Ein Heldenleben excerpt', { exact: true }).first().waitFor();
});

console.log('Reader');
const label = () => page.locator('header .text-\\[12px\\]').first().innerText();
await step('open a PDF in the reader', async () => {
  await page.getByRole('searchbox').fill('mozart');
  await page.getByText('Mozart - Horn Concerto No 4').first().click();
  await page.locator('[data-reader] canvas').first().waitFor();
  await page.waitForTimeout(800);
  assert((await label()).includes('1 / 6'), await label());
  await shot('05-reader');
});

await step('turn pages with the Bluetooth pedal (arrow / Page Down keys)', async () => {
  await page.keyboard.press('ArrowRight');
  await page.waitForTimeout(350);
  assert((await label()).includes('2 / 6'), await label());
  await page.keyboard.press('PageDown');
  await page.waitForTimeout(350);
  assert((await label()).includes('3 / 6'), await label());
  await page.keyboard.press('ArrowLeft');
  await page.waitForTimeout(350);
  assert((await label()).includes('2 / 6'), await label());
});

await step('turn pages by tapping the right / left side', async () => {
  await page.touchscreen.tap(1300, 600);
  await page.waitForTimeout(350);
  assert((await label()).includes('3 / 6'), await label());
  await page.touchscreen.tap(60, 600);
  await page.waitForTimeout(350);
  assert((await label()).includes('2 / 6'), await label());
});

await step('turn pages by swiping', async () => {
  const swipe = async (from, to) => {
    await page.evaluate(async ([x0, x1]) => {
      const el = document.querySelector('.reader-stage');
      const fire = (type, x) => el.dispatchEvent(new PointerEvent(type, { pointerId: 7, pointerType: 'touch', clientX: x, clientY: 600, bubbles: true, isPrimary: true, buttons: type === 'pointerup' ? 0 : 1 }));
      fire('pointerdown', x0);
      for (let i = 1; i <= 8; i++) { fire('pointermove', x0 + ((x1 - x0) * i) / 8); await new Promise((r) => setTimeout(r, 16)); }
      fire('pointerup', x1);
    }, [from, to]);
    await page.waitForTimeout(400);
  };
  await swipe(1000, 400);
  assert((await label()).includes('3 / 6'), await label());
  await swipe(400, 1000);
  assert((await label()).includes('2 / 6'), await label());
});

await step('two-page mode shows pages side by side', async () => {
  await page.getByRole('button', { name: 'Two pages' }).click();
  await page.waitForTimeout(600);
  assert(/1–2 \/ 6|2–3 \/ 6/.test(await label()), await label());
  await shot('06-two-page');
});

await step('split mode: apply a dividing line to a page range', async () => {
  await page.getByRole('button', { name: 'Single' }).click();
  await page.getByRole('button', { name: 'Tools' }).click();
  await page.getByRole('tab', { name: 'Display' }).click();
  await page.getByRole('radio', { name: 'Range' }).click();
  await page.getByLabel('From').fill('1');
  await page.getByLabel('to', { exact: true }).fill('3');
  await page.getByRole('button', { name: 'Apply split' }).click();
  await page.waitForTimeout(400);
  await shot('07-split-editor');
  await page.keyboard.press('Escape');
  await page.keyboard.press('Home');
  // Walk forward: pages 1–3 now take two frames each.
  const seen = [];
  for (let i = 0; i < 7; i++) { seen.push(await label()); await page.keyboard.press('ArrowRight'); await page.waitForTimeout(260); }
  await shot('08-split-reading');
  const halves = seen.filter((s) => /▴|▾/.test(s)).length;
  assert(halves >= 5, seen.join(' | '));
});

await step('split mode is not restored when the PDF is reopened', async () => {
  await page.getByRole('button', { name: 'Back' }).first().click();
  await page.getByText('Mozart - Horn Concerto No 4').first().click();
  await page.locator('[data-reader] canvas').first().waitFor();
  await page.waitForTimeout(500);
  assert(!/▴|▾/.test(await label()), await label());
});

console.log('Annotation');
const strokeCount = async () => (await getAll('ink')).reduce((a, p) => a + (p.deleted ? 0 : p.strokes.length), 0);
async function drawPen(points, pressure = 0.6) {
  await page.evaluate(async ([pts, pr]) => {
    const el = document.elementFromPoint(pts[0][0], pts[0][1]);
    const fire = (type, x, y) => el.dispatchEvent(new PointerEvent(type, { pointerId: 3, pointerType: 'pen', clientX: x, clientY: y, pressure: type === 'pointerup' ? 0 : pr, bubbles: true, buttons: type === 'pointerup' ? 0 : 1 }));
    fire('pointerdown', ...pts[0]);
    for (const p of pts.slice(1)) { fire('pointermove', ...p); await new Promise((r) => requestAnimationFrame(r)); }
    fire('pointerup', ...pts[pts.length - 1]);
  }, [points, pressure]);
  await page.waitForTimeout(150);
}
const wave = (x0, y0, w, n = 24) => Array.from({ length: n }, (_, i) => [x0 + (w * i) / (n - 1), y0 + Math.sin(i / 2) * 14]);

await step('write with the pen (Pencil pointer events, pressure)', async () => {
  await page.keyboard.press('Home');
  await page.getByRole('button', { name: 'Annotate' }).click();
  await drawPen(wave(560, 300, 220), 0.9);
  await drawPen(wave(560, 360, 220), 0.2);
  assert(await strokeCount() === 2, `strokes=${await strokeCount()}`);
  const ink = await getAll('ink');
  const s = ink[0].strokes;
  assert(s[0].pressure === true && s[0].pts[2] > 0.8 && s[1].pts[2] < 0.3, 'pressure not recorded');
});

await step('change colour, thickness, highlighter', async () => {
  await page.getByRole('toolbar').getByRole('button', { name: 'Blue' }).click();
  await page.getByRole('toolbar').getByRole('button', { name: 'Thickness 5' }).click();
  await drawPen(wave(560, 430, 200));
  await page.getByRole('toolbar').getByRole('button', { name: 'Highlighter' }).click();
  await page.getByRole('toolbar').getByRole('button', { name: 'Green' }).click();
  await drawPen([[540, 500], [800, 500]]);
  const all = (await getAll('ink')).flatMap((p) => p.strokes);
  assert(all.some((s) => s.color === 'blue' && s.size === 3.4 && s.tool === 'pen'), 'blue thick pen missing');
  assert(all.some((s) => s.tool === 'highlighter' && s.color === 'green'), 'highlighter missing');
  await shot('09-annotations');
});

await step('undo and redo', async () => {
  await page.getByRole('toolbar').getByRole('button', { name: 'Undo' }).click();
  await page.waitForTimeout(150);
  assert(await strokeCount() === 3, `after undo ${await strokeCount()}`);
  await page.getByRole('toolbar').getByRole('button', { name: 'Redo' }).click();
  await page.waitForTimeout(150);
  assert(await strokeCount() === 4, `after redo ${await strokeCount()}`);
});

await step('eraser: whole stroke and partial', async () => {
  await page.getByRole('toolbar').getByRole('button', { name: 'Eraser' }).click();
  await page.getByRole('toolbar').getByRole('button', { name: 'Whole stroke' }).click();
  await drawPen([[540, 500], [545, 500], [550, 500]]);
  assert(await strokeCount() === 3, `whole erase ${await strokeCount()}`);
  await page.getByRole('toolbar').getByRole('button', { name: 'Partial' }).click();
  await drawPen([[670, 280], [670, 300], [670, 320]]); // cut through the middle of the first wave
  const n = await strokeCount();
  assert(n === 4, `partial erase should split one stroke into two: ${n}`);
  await shot('10-erased');
});

await step('fingers turn pages while the pen tool is active (palm/finger separation)', async () => {
  await page.getByRole('toolbar').getByRole('button', { name: 'Pen' }).click();
  const before = await strokeCount();
  await page.touchscreen.tap(1300, 700);
  await page.waitForTimeout(350);
  assert((await label()).includes('2 / 6'), await label());
  assert(await strokeCount() === before, 'finger drew');
  await page.keyboard.press('ArrowLeft');
  await page.waitForTimeout(300);
});

await step('annotations persist after closing the PDF and reloading the app', async () => {
  await page.getByRole('button', { name: 'Done' }).click();
  await page.getByRole('button', { name: 'Back' }).first().click();
  await page.reload();
  await page.waitForTimeout(1200);
  await page.getByRole('button', { name: 'Recent', exact: true }).click();
  await page.getByText('Mozart - Horn Concerto No 4').first().click();
  await page.locator('[data-reader] canvas').first().waitFor();
  await page.keyboard.press('Home');
  await page.waitForTimeout(900);
  assert(await strokeCount() === 4, `after reload ${await strokeCount()}`);
  // The ink canvas of page 1 must actually contain the strokes.
  const painted = await page.evaluate(() => {
    const c = [...document.querySelectorAll('[data-reader] canvas')].find((x) => x.className.includes('pointer-events-none') && x.getBoundingClientRect().left > 0 && x.getBoundingClientRect().left < 1366);
    const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
    let n = 0; for (let i = 3; i < d.length; i += 4) if (d[i] > 0) n++;
    return n;
  });
  assert(painted > 500, `ink canvas empty (${painted})`);
  await shot('11-reopened');
});

await step('export a flattened annotated PDF (with editable data attached)', async () => {
  await page.getByRole('button', { name: 'Tools' }).click();
  await page.getByRole('tab', { name: 'Document' }).click();
  const dl = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Export annotated PDF' }).click();
  const d = await dl;
  const path = `${OUT}exported.pdf`;
  await d.saveAs(path);
  const pdf = await PDFDocument.load(readFileSync(path));
  assert(pdf.getPageCount() === 6, 'page count');
  const names = pdf.catalog.lookup(PDFName.of('Names'));
  assert(names && String(names).includes('EmbeddedFiles'), 'annotation data not attached');
  await page.keyboard.press('Escape');
});

console.log('Metronome');
await step('metronome: BPM range, ± buttons, time signatures, accents, stable timing', async () => {
  await page.getByRole('button', { name: 'Tools' }).click();
  await page.getByRole('tab', { name: 'Metronome' }).click();
  const slider = page.getByRole('slider', { name: 'Tempo' });
  await slider.fill('10');
  assert(await page.locator('[aria-live=polite]').first().innerText() === '10', 'min');
  await slider.fill('300');
  assert(await page.locator('[aria-live=polite]').first().innerText() === '300', 'max');
  await slider.fill('120');
  await page.getByRole('button', { name: 'Faster' }).click();
  await page.getByRole('button', { name: 'Faster' }).click();
  await page.getByRole('button', { name: 'Slower' }).click();
  assert(await page.locator('[aria-live=polite]').first().innerText() === '121', 'plus/minus');
  await slider.fill('120');
  await page.getByRole('button', { name: '3/4', exact: true }).click();
  await page.getByRole('button', { name: 'Start', exact: true }).click();
  await page.waitForTimeout(3200);
  await shot('12-metronome');
  const beats = await page.evaluate(() => window.__classico.metronomeBeats.map((b) => ({ t: b.time, l: b.level, i: b.index })));
  await page.getByRole('button', { name: 'Stop', exact: true }).click();
  assert(beats.length >= 6, `beats ${beats.length}`);
  const gaps = beats.slice(1).map((b, i) => b.t - beats[i].t);
  assert(gaps.every((g) => Math.abs(g - 0.5) < 1e-6), `uneven gaps ${gaps}`);
  assert(beats.every((b) => (b.i === 0 ? b.l === 2 : b.l === 0)), 'accent pattern');
  await page.getByRole('button', { name: '6/8', exact: true }).click();
});

console.log('Tuner');
await step('tuner: detects the note, 442 Hz reference, cents, in-tune / flat states', async () => {
  await page.getByRole('tab', { name: 'Tuner' }).click();
  await page.waitForTimeout(2500);
  await shot('13-tuner');
  const txt = await page.getByRole('dialog').innerText();
  assert(/\bA\b[\s\S]*4/.test(txt), `note not detected: ${txt.slice(0, 120)}`);
  assert(/44[12]\.\d Hz/.test(txt), 'frequency missing');
  assert(txt.includes('In tune'), 'should be in tune at 442');
  assert(txt.includes('A4 = 442 Hz'), 'reference');
  for (let i = 0; i < 8; i++) await page.getByRole('button', { name: 'Raise reference' }).click(); // 450 Hz
  await page.waitForTimeout(1500);
  const t2 = await page.getByRole('dialog').innerText();
  assert(t2.includes('A4 = 450 Hz'), 'ref change');
  assert(/−3[01] ¢/.test(t2), `expected ≈ −31 cents: ${t2.match(/.{0,6}¢/)}`);
  await shot('14-tuner-flat');
  for (let i = 0; i < 8; i++) await page.getByRole('button', { name: 'Lower reference' }).click();
  await page.keyboard.press('Escape');
});

await page.getByRole('button', { name: 'Back' }).first().click();

console.log('Practice');
await step('create a session, add exercises and recovery intervals, reorder', async () => {
  await page.getByRole('button', { name: 'Practice', exact: true }).click();
  await page.getByRole('button', { name: 'New session' }).first().click();
  await page.getByRole('dialog').getByRole('textbox').fill('Morning routine');
  await page.getByRole('button', { name: 'Create' }).click();
  const addEx = async (q, title, from, to) => {
    await page.getByRole('button', { name: 'Add exercise' }).click();
    await page.getByRole('dialog').getByRole('textbox').nth(1).fill(q);
    await page.getByRole('dialog').getByRole('button', { name: new RegExp(q, 'i') }).first().click();
    if (title) await page.getByLabel('Exercise name').fill(title);
    if (from) { await page.getByLabel('From').fill(String(from)); await page.getByLabel('to', { exact: true }).fill(String(to)); }
    await page.getByRole('dialog').getByRole('button', { name: 'Add' }).click();
  };
  await addEx('Kopprasch', 'Etude 1', 1, 1);
  await addEx('Kopprasch', 'Etude 2', 2, 2);
  await page.getByRole('button', { name: 'Add recovery' }).click();
  await page.getByRole('option', { name: /10/ }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Save' }).click();
  await addEx('Mozart', 'Mozart concerto');
  await page.getByRole('button', { name: 'Add recovery' }).click();
  await page.getByRole('option', { name: /^0/ }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Save' }).click();
  // Reorder: drag the last item (0-min recovery) above "Mozart concerto".
  const handles = page.getByRole('button', { name: 'Drag to reorder' });
  const h = await handles.nth(4).boundingBox(), t = await handles.nth(3).boundingBox();
  await page.mouse.move(h.x + 10, h.y + 10); await page.mouse.down();
  await page.mouse.move(t.x + 10, t.y - 8, { steps: 10 }); await page.mouse.up();
  await page.waitForTimeout(250);
  const s = (await getAll('sessions'))[0];
  const kinds = s.items.map((i) => (i.kind === 'recovery' ? `R${i.minutes}` : i.title));
  assert(JSON.stringify(kinds) === JSON.stringify(['Etude 1', 'Etude 2', 'R10', 'R0', 'Mozart concerto']), kinds.join(','));
  await shot('15-session-editor');
});

await step('run: study timer, manual recovery start, pause, skip, resume, summary', async () => {
  await page.getByRole('button', { name: 'Start' }).first().click();
  await page.waitForTimeout(300);
  // Make the run 15 min old instantly (timestamps are the source of truth).
  const shift = (ms) => page.evaluate((d) => {
    const p = window.__classico.usePractice;
    p.getState().update((s) => ({ ...s, startedAt: s.startedAt - d, studySince: s.studySince != null ? s.studySince - d : null, recovery: s.recovery ? { ...s.recovery, since: s.recovery.since != null ? s.recovery.since - d : null } : null }));
  }, ms);
  await shift(15 * 60000);
  await page.getByRole('button', { name: /Done — next/ }).click();
  await page.getByRole('button', { name: /Done — next/ }).click();
  // Recovery screen: countdown does not start by itself.
  await page.getByText('Press Start when you are ready').waitFor();
  const st = () => page.evaluate(() => { const s = window.__classico.usePractice.getState(); return { study: s.studyMs(), rec: s.recoveryMs(), run: s.run }; });
  const a = await st();
  await page.waitForTimeout(600);
  assert((await st()).rec === 0, 'recovery started on its own');
  await page.getByRole('button', { name: 'Start', exact: true }).click();
  await page.waitForTimeout(400);
  const b1 = await st();
  await page.waitForTimeout(800);
  const b2 = await st();
  assert(b1.study === b2.study, 'study timer must stop during recovery');
  assert(b2.rec > b1.rec, 'recovery countdown not running');
  await shot('16-recovery');
  // Let the 10-minute recovery run out.
  await shift(10 * 60000);
  await page.waitForTimeout(600);
  const c = await st();
  assert(c.run.recovery === null && c.run.studySince != null, 'study did not resume after recovery');
  assert(Math.abs(c.rec - 10 * 60000) < 1500, `recovery total ${c.rec}`);
  await page.getByRole('button', { name: 'Next exercise' }).click();
  // 0-minute recovery: skip → study keeps running.
  await page.getByRole('button', { name: 'Skip' }).click();
  await page.getByRole('button', { name: 'Next exercise' }).click();
  await shift(20 * 60000);
  const d = await st();
  assert(Math.abs(d.study - 35 * 60000) < 15000, `study ${d.study / 60000} min`);
  await page.getByRole('button', { name: 'Open score' }).first().click();
  await page.locator('[data-reader] canvas').first().waitFor();
  assert(await page.getByRole('button', { name: 'Back to the practice session' }).isVisible(), 'practice pill missing in reader');
  await page.getByRole('button', { name: 'Back to the practice session' }).click();
  await page.getByRole('button', { name: /Done$/ }).click().catch(() => {});
  await page.getByRole('button', { name: 'Finish' }).first().click();
  await page.getByRole('dialog').getByRole('button', { name: 'Finish' }).click();
  await page.getByText('Session summary').waitFor();
  await shot('17-summary');
  const log = (await getAll('logs'))[0];
  assert(Math.round(log.studyMs / 60000) === 35 && Math.round(log.recoveryMs / 60000) === 10, `log ${log.studyMs} ${log.recoveryMs}`);
  assert(log.recoveriesCompleted === 1 && log.exercisesCompleted === 3, `counts ${log.exercisesCompleted}/${log.recoveriesCompleted}`);
  await page.getByRole('button', { name: 'Done' }).click();
  await page.getByRole('radio', { name: 'History' }).click();
  await page.getByText('Morning routine').first().waitFor();
});

console.log('Settings, offline, backup');
await step('language switch: Italian everywhere, back to English', async () => {
  await page.getByRole('button', { name: 'Settings', exact: true }).click();
  await page.getByRole('radio', { name: 'Italiano' }).click();
  await page.getByText('Impostazioni').first().waitFor();
  assert(await page.getByRole('button', { name: 'Libreria' }).isVisible(), 'sidebar not translated');
  await shot('18-settings-it');
  await page.getByRole('radio', { name: 'English' }).click();
});

await step('pedal key assignment', async () => {
  await page.getByRole('button', { name: 'Assign key' }).first().click();
  await page.keyboard.press('KeyN');
  const s = await page.evaluate(() => window.__classico.useSettings.getState().pedalNext);
  assert(s.includes('n'), JSON.stringify(s));
});

await step('dark mode', async () => {
  await page.getByRole('radio', { name: 'Dark' }).click();
  assert(await page.evaluate(() => document.documentElement.dataset.theme) === 'dark', 'theme');
  await page.getByRole('button', { name: 'Home', exact: true }).click();
  await shot('19-dark-home');
  await page.getByRole('button', { name: 'Settings', exact: true }).click();
  await page.getByRole('radio', { name: 'Light' }).click();
});

await step('backup: create and restore into an empty library', async () => {
  const dl = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Create backup' }).click();
  const path = `${OUT}backup.zip`;
  await (await dl).saveAs(path);
  assert(existsSync(path), 'no backup');
  // Wipe the local database, then restore.
  await page.evaluate(() => new Promise((r) => { const q = indexedDB.deleteDatabase('classico'); q.onsuccess = q.onerror = q.onblocked = () => r(); setTimeout(r, 1500); }));
  await page.reload();
  await page.waitForTimeout(1200);
  await page.evaluate(() => window.__classico.useSettings.getState().set({ lang: 'en' }));
  await page.getByRole('button', { name: 'Settings', exact: true }).click();
  const chooser = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: 'Choose file' }).click();
  await (await chooser).setFiles(path);
  await page.getByText(/Restored 4 documents/).waitFor({ timeout: 15000 });
  assert(await strokeCount() === 4, `annotations after restore: ${await strokeCount()}`);
  const live = (await getAll('folders')).filter((f) => !f.deleted).map((f) => f.name).sort();
  assert(live.length === 5, `default folders duplicated by restore: ${live.join(', ')}`);
});

await step('offline: the app and the library work with no connection', async () => {
  await page.waitForTimeout(1500); // service worker precache
  await ctx.setOffline(true);
  await page.reload();
  await page.waitForTimeout(1500);
  await page.getByRole('button', { name: 'Library', exact: true }).click();
  await openFolder('Mozart');
  await page.getByText('Mozart - Horn Concerto No 4').first().click();
  await page.locator('[data-reader] canvas').first().waitFor();
  await page.waitForTimeout(700);
  await page.getByRole('button', { name: 'Annotate' }).click();
  await drawPen(wave(560, 650, 200));
  assert(await strokeCount() === 5, 'offline annotation');
  await page.getByRole('button', { name: 'Done' }).click();
  await page.getByRole('button', { name: 'Back' }).first().click();
  await page.getByRole('button', { name: 'New folder' }).first().click();
  await page.getByLabel('Folder name').fill('Offline folder');
  await page.getByRole('button', { name: 'Create' }).click();
  assert((await getAll('folders')).some((f) => f.name === 'Offline folder'), 'offline folder');
  await shot('20-offline');
  await ctx.setOffline(false);
});

await step('portrait orientation layout', async () => {
  await page.setViewportSize({ width: 1024, height: 1366 });
  await page.getByRole('button', { name: 'Home', exact: true }).click();
  await page.waitForTimeout(300);
  await shot('21-portrait-home');
  await page.getByText('Mozart - Horn Concerto No 4').first().click();
  await page.locator('[data-reader] canvas').first().waitFor();
  await page.waitForTimeout(800);
  await shot('22-portrait-reader');
  await page.getByRole('button', { name: 'Back' }).first().click();
  await page.setViewportSize({ width: 1366, height: 1024 });
});

console.log('Zoom, selection, scanned PDFs');
const cdp = await ctx.newCDPSession(page);
const touch = (type, points) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: points.map(([x, y], i) => ({ x, y, id: i + 1 })) });
/** Synthetic two-finger gesture on the reader stage (pointer events, like iPadOS sends). */
async function pinch(from, to, steps = 10) {
  await page.evaluate(async ([a, b, n]) => {
    const el = document.querySelector('.reader-stage');
    const fire = (type, id, x, y) => el.dispatchEvent(new PointerEvent(type, { pointerId: id, pointerType: 'touch', clientX: x, clientY: y, bubbles: true, buttons: type === 'pointerup' ? 0 : 1 }));
    fire('pointerdown', 11, ...a[0]); fire('pointerdown', 12, ...a[1]);
    for (let i = 1; i <= n; i++) {
      const lerp = (k) => [a[k][0] + ((b[k][0] - a[k][0]) * i) / n, a[k][1] + ((b[k][1] - a[k][1]) * i) / n];
      fire('pointermove', 11, ...lerp(0)); fire('pointermove', 12, ...lerp(1));
      await new Promise((r) => setTimeout(r, 16));
    }
    fire('pointerup', 11, ...b[0]); fire('pointerup', 12, ...b[1]);
  }, [from, to, steps]);
  await page.waitForTimeout(500);
}
const zoomOf = () => page.evaluate(() => {
  const t = getComputedStyle(document.querySelector('[data-frame-current]')).transform;
  return t === 'none' ? { s: 1, x: 0, y: 0 } : (([a, , , , e, f]) => ({ s: a, x: e, y: f }))(t.slice(7, -1).split(',').map(Number));
});

await step('pinch to zoom the page, pan, write while zoomed, back to full page', async () => {
  await page.getByRole('button', { name: 'Recent', exact: true }).click();
  await page.getByText('Mozart - Horn Concerto No 4').first().click();
  await page.locator('[data-reader] canvas').first().waitFor();
  await page.keyboard.press('Home');
  await page.waitForTimeout(600);
  const before = await label();
  await pinch([[600, 500], [700, 500]], [[500, 500], [800, 500]]); // fingers spread 100 → 300 px
  let z = await zoomOf();
  assert(Math.abs(z.s - 3) < 0.05, `zoom ${z.s}`);
  assert(await page.getByRole('button', { name: 'Back to full page' }).innerText().then((x) => x.includes('300%')), 'zoom pill');
  // The content under the fingers' midpoint (650, 500 on the stage) stays put.
  const stageTop = await page.locator('.reader-stage').evaluate((e) => e.getBoundingClientRect().top);
  assert(Math.abs(z.x - (650 - 650 * 3)) < 2 && Math.abs(z.y - ((500 - stageTop) - (500 - stageTop) * 3)) < 2, `anchor ${z.x},${z.y}`);
  // One finger now pans instead of turning the page.
  await page.evaluate(async () => {
    const el = document.querySelector('.reader-stage');
    const fire = (type, x) => el.dispatchEvent(new PointerEvent(type, { pointerId: 21, pointerType: 'touch', clientX: x, clientY: 600, bubbles: true, buttons: type === 'pointerup' ? 0 : 1 }));
    fire('pointerdown', 900); for (let i = 1; i <= 6; i++) { fire('pointermove', 900 - i * 40); await new Promise((r) => setTimeout(r, 16)); } fire('pointerup', 660);
  });
  await page.waitForTimeout(400);
  const z2 = await zoomOf();
  assert(Math.abs(z2.x - (z.x - 240)) < 2, `pan ${z.x} → ${z2.x}`);
  assert(await label() === before, 'page turned while zoomed');
  await page.waitForTimeout(500); // sharper re-render at the new zoom
  await shot('23-zoomed');
  // Write while zoomed: a 120 px screen stroke is 120 / (total scale) page units long.
  await page.getByRole('button', { name: 'Annotate' }).click();
  const n0 = await strokeCount();
  await drawPen(Array.from({ length: 13 }, (_, i) => [600 + i * 10, 450]));
  assert(await strokeCount() === n0 + 1, 'stroke while zoomed');
  const zoomedW = await page.locator('[data-frame-current] [data-ink-page]').first().evaluate((e) => e.getBoundingClientRect().width);
  const s = (await getAll('ink')).flatMap((p) => p.strokes).at(-1);
  const len = s.pts[s.pts.length - 3] - s.pts[0];
  const expected = 120 * 595.28 / zoomedW;
  assert(Math.abs(len - expected) / expected < 0.05, `stroke length ${len.toFixed(1)} vs ${expected.toFixed(1)}`);
  await page.getByRole('button', { name: 'Done' }).click();
  await page.getByRole('button', { name: 'Back to full page' }).click();
  await page.waitForTimeout(400);
  assert((await zoomOf()).s === 1, 'reset');
  // Pinching in below 100% snaps back to the whole page.
  await pinch([[500, 500], [800, 500]], [[600, 500], [700, 500]]);
  assert((await zoomOf()).s === 1, 'zoom below 1');
  await page.getByRole('button', { name: 'Back' }).first().click();
});

await step('long-press a file: selection mode with circles, tick on the selected one', async () => {
  await page.getByRole('button', { name: 'Library', exact: true }).click();
  await page.waitForTimeout(300);
  const tiles = page.locator('[data-item-kind]');
  const total = await tiles.count();
  const box = await page.locator('[data-item-kind=doc]').first().boundingBox();
  await touch('touchStart', [[box.x + box.width / 2, box.y + 80]]);
  await page.waitForTimeout(650);
  await touch('touchEnd', []);
  await page.waitForTimeout(300);
  assert(await page.getByRole('button', { name: 'Select all' }).isVisible(), 'selection mode did not start');
  assert(await page.locator('[data-check]').count() === total, `circles ${await page.locator('[data-check]').count()} / ${total}`);
  assert(await page.locator('[data-check=on]').count() === 1, `selected after long press: ${await page.locator('[data-check=on]').count()}`);
  // The circle sits at the bottom centre of the tile.
  const c = await page.locator('[data-item-kind=doc] [data-check]').first().boundingBox();
  assert(Math.abs(c.x + c.width / 2 - (box.x + box.width / 2)) < 3, 'circle not centred');
  const f = await page.locator('[data-item-kind=folder]').first().boundingBox();
  await page.touchscreen.tap(f.x + f.width / 2, f.y + 50);
  await page.waitForTimeout(200);
  assert(await page.locator('[data-check=on]').count() === 2, 'tap did not add to the selection');
  await shot('24-selection');
  await page.touchscreen.tap(f.x + f.width / 2, f.y + 50);
  await page.getByRole('button', { name: 'Done' }).click();
  assert(await page.locator('[data-check]').count() === 0, 'circles left after Done');
});

await step('long-press and keep moving: drags the file into a folder', async () => {
  const doc = page.locator('[data-item-kind=doc]').first();
  const name = (await doc.innerText()).split('\n')[0];
  const a = await doc.boundingBox();
  const b = await page.locator('[data-item-kind=folder]', { hasText: 'Repertoire' }).boundingBox();
  const p0 = [a.x + a.width / 2, a.y + 80];
  await touch('touchStart', [p0]);
  await page.waitForTimeout(650);
  for (let i = 1; i <= 10; i++) { await touch('touchMove', [[p0[0] + ((b.x + b.width / 2 - p0[0]) * i) / 10, p0[1] + ((b.y + 50 - p0[1]) * i) / 10]]); await page.waitForTimeout(16); }
  await touch('touchEnd', []);
  await page.waitForTimeout(400);
  const rep = (await getAll('folders')).find((x) => x.name === 'Repertoire');
  const d = (await getAll('docs')).find((x) => x.name === name);
  assert(d && d.folderId === rep.id, `${name} not moved`);
  await page.getByRole('button', { name: 'Done' }).click().catch(() => {});
});

await step('scanned PDF (JPEG 2000 images) renders instead of a blank page', async () => {
  const chooser = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: 'Import PDF' }).first().click();
  await (await chooser).setFiles(`${FX}/Brahms - Horn Trio (scan).pdf`);
  await page.getByText(/Imported/).first().waitFor({ timeout: 15000 });
  await page.locator('[data-item-kind=doc]', { hasText: 'Horn Trio' }).getByRole('button').first().click();
  await page.locator('[data-frame-current] canvas').first().waitFor();
  await page.waitForTimeout(1500);
  const dark = await page.evaluate(() => {
    const c = document.querySelector('[data-frame-current] canvas');
    const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
    let n = 0; for (let i = 0; i < d.length; i += 4) if (d[i] < 100) n++;
    return n;
  });
  await shot('25-scan');
  assert(dark > 5000, `scanned page is blank (${dark} dark pixels)`);
  await page.getByRole('button', { name: 'Back' }).first().click();
});

await step('no uncaught errors in the console', async () => { assert(!errors.length, errors.slice(0, 3).join(' | ')); });

await browser.close();
server.kill();

console.log(failed ? `\n${failed} failed` : '\nAll passed');
process.exit(failed ? 1 : 0);
