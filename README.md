# Classico

A digital music workspace for classical musicians: a PDF score library, a reader with annotations and page-turn pedal support, a metronome, a tuner and a practice planner with recovery intervals.

Classico is a Progressive Web App built for **Safari on iPad** in landscape, and it also works in portrait. It runs offline once loaded; cloud sync is optional.

## Features

- **Library**
  - Folders and subfolders, with 9 colours and any emoji. The four suggested folders (Technical Studies, Repertoire, Auditions, Orchestra) can be renamed or deleted like any other.
  - PDF import from Files or iCloud Drive, several at a time, or by drag & drop.
  - Documents can be renamed (title, composer, keywords), moved, duplicated and deleted, with undo.
  - Selection: tap **Select**, or touch and hold any file or folder. Every item then shows a circle at its bottom centre, ticked when selected. Keep holding and move the finger to drag the item(s) into a folder.
  - Favorites and Recent.
  - Ordering is manual by default (long-press and drag to reorder or to drop into a folder). Sorting by name, composer, date added or last opened is optional.
  - Grid and list views.
- **Search:** global search by composer, title, file name, folder or keyword. Results show the folder each document lives in.
- **Reader**
  - Single, two-page and split modes. Split shows half a page at a time with a draggable dividing line, for this page, a page range or all pages. It never changes the PDF, is turned on by hand and is not restored when the PDF is reopened.
  - Page turns by tapping the left or right third of the page, by swiping, or with a Bluetooth pedal. Pedal keys are configurable and default to → / Page Down for next and ← / Page Up for previous. Home / End jump to the first / last page.
  - Pinch with two fingers to zoom in (up to 400%) and write on the enlarged page. While zoomed, one finger moves around the page; the zoom badge returns to the whole page. On a Mac or trackpad: pinch or ⌘-scroll.
  - Scanned scores are supported, including JBIG2 and JPEG 2000 images (the decoders are bundled and work offline).
  - The last page read is remembered.
- **Annotations**
  - Pen and highlighter in red, yellow, blue and green, with 5 thicknesses and Apple Pencil pressure. Strokes are smoothed along a curve and have round ends.
  - The eraser removes whole strokes or parts of strokes. Undo / redo is available on the toolbar, with ⌘Z, or with a two-finger tap.
  - The Pencil draws while fingers keep turning pages; finger drawing is optional. The toolbar floats and can dock at the top or bottom.
  - Annotations are stored separately from the PDF (the original is never modified) and are saved after every stroke.
  - **Export** produces a flattened PDF, with the editable annotation data attached inside it.
- **Metronome**
  - 10–300 BPM, set with a slider, ± buttons (hold to repeat) or tap tempo.
  - Time signatures 1/4, 2/4, 3/4, 4/4, 5/4, 2/2, 3/8, 6/8, 9/8 and 12/8, with an accented first beat (and secondary accents in compound time).
  - A soft, low click with volume control.
  - Sample-accurate Web Audio scheduling.
- **Tuner**
  - Uses the microphone. Shows the note, octave, frequency and cents on a −50…+50 scale: green when within ±4 cents, red when sharp or flat.
  - Reference A4 is 442 Hz by default and adjustable from 430 to 450 Hz.
  - Pitch detection uses the McLeod method with smoothing, so readings stay stable.
- **Practice**
  - Sessions made of exercises (a whole PDF or a page range) and recovery intervals (0, 5, 10, 15, 30, 45 or 60 minutes, picked from a wheel), reordered by drag.
  - The recovery countdown starts only when you press Start. You can pause, resume or skip it.
  - The study timer excludes recovery time. It is computed from timestamps, so it stays correct when the iPad sleeps or the app is closed.
  - A summary at the end, plus history.
  - Scores open in the same reader, with a pill to return to the session.
- **Settings:** language (Italian / English, following the system by default), appearance (light / dark / system), default view, page-turn gestures, pedal keys with a tester, metronome, tuner, annotations, cloud account and sync, conflicts, backup / restore, and storage.

## Development

Requires Node 20 or newer.

```bash
npm install
npm run dev          # http://localhost:5173
npm run typecheck
npm test             # unit tests (pitch detection, practice timer, sync & merge, two-device simulation)
npm run build        # production build in dist/
npm run preview      # serve dist/
npm run test:e2e     # end-to-end acceptance suite, run after `npm run build`
```

The end-to-end suite drives Chromium at iPad size (1366 × 1024, touch) through Playwright. If Playwright is not installed locally, it uses a global install. The suite:

- generates its own test PDFs and a 442 Hz test tone;
- covers the library, reader, annotations, metronome, tuner (with a fake microphone), practice, settings, backup / restore, offline mode and portrait layout;
- saves screenshots in `tests/e2e/out/`.

Stack: React 19, TypeScript, Vite, Tailwind CSS 4, zustand, IndexedDB (`idb`), PDF.js, pdf-lib, perfect-freehand, vite-plugin-pwa (Workbox) and Supabase JS.

## Cloud sync (optional)

Everything works without an account. Data lives in IndexedDB on the device.

To sync between devices you need your own **Supabase** project. The free tier is enough.

1. Create a project at [supabase.com](https://supabase.com).
2. In **SQL Editor**, run [`supabase/schema.sql`](supabase/schema.sql). It creates:
   - the `classico_records` table with row-level security, so each user only sees their own rows;
   - the `classico_push` function, which gives optimistic concurrency;
   - the private storage bucket `pdfs`, with per-user policies.
3. In **Authentication → Providers**, make sure **Email** is enabled. With "Confirm email" on, which is the default, new accounts must click the link in the confirmation email before signing in. In **Authentication → URL Configuration**, set the Site URL to where Classico is hosted.
4. Copy the **Project URL** and the **anon public key** from **Project Settings → API**, then give them to the app in one of two ways:
   - at build time: copy `.env.example` to `.env` and fill in `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`. For GitHub Pages, set them as repository *variables*;
   - or at run time: **Settings → Cloud account → Server** inside the app, saved on that device only.

The anon key is designed to be public; access is enforced by row-level security. **Never use the `service_role` key in Classico.** No credentials are hard-coded in this repository.

How sync works:

- Changes are queued locally and pushed when online: a few seconds after a change, on reconnect, when the app returns to the foreground, and every 90 s.
- Original PDFs are uploaded once to private storage, and downloaded on other devices when needed.
- **Annotations are merged stroke by stroke**, so strokes written offline on two devices are both kept.
- For other records edited on two devices, the newest edit is applied and the other version is kept under **Settings → Synchronization → Conflicts**, where you can restore it. Nothing is silently overwritten.
- The last page read and recent history stay on each device.

## Backup & restore

**Settings → Backup** creates a `.zip` containing every PDF, folder, annotation, practice session and history entry. On iPad it opens the share sheet, so you can save it to Files or iCloud Drive.

Restoring **merges** the backup into the current library. It never deletes anything: annotations are merged, and newer local edits are kept.

## Deploy

Any static host works, served over HTTPS (required for the service worker and the microphone). The build uses relative paths, so it also works in a sub-folder.

- **GitHub Pages:** `.github/workflows/deploy.yml` runs the unit tests, builds and publishes at every push to `main`. Enable it in **Settings → Pages → Source: GitHub Actions**.
- **Elsewhere:** `npm run build` and upload `dist/`. Set `BASE_PATH=/sub/path/` if you need absolute paths.

## Installing on iPad

1. Open the site in **Safari**.
2. Tap **Share → Add to Home Screen**.
3. Open Classico from the Home Screen. It runs full screen and works offline after the first load.

Installing matters: Safari may delete the data of websites that are not used for a while, but not the data of Home Screen apps. Classico also asks for persistent storage, and the result is shown in **Settings → Storage**.

## Browser and iPadOS limitations

These are the honest limits of a web app on iPadOS:

- **Apple Pencil:** pressure and the Pencil / finger distinction are supported. The Pencil Pro **squeeze** and Pencil 2 **double-tap** gestures, and barrel roll, are **not** available to web apps, so Classico does not use them.
- **Page-turn pedals:** pedals must work as a **Bluetooth keyboard (HID)**, which is how AirTurn, PageFlip and similar pedals work in keyboard mode. Pair them in iPadOS Settings → Bluetooth. Safari has no Web Bluetooth, so pedals that need a proprietary app or protocol cannot connect. If a pedal sends different keys, assign them in **Settings → Bluetooth pedal & keyboard**.
- **Microphone (tuner):** Safari asks for permission the first time, and the site must be served over HTTPS. If permission was denied, re-enable it in iPadOS Settings → Apps → Safari → Microphone, or with the "aA" menu → Website Settings.
- **Audio:** the metronome and tuner start after a tap, as Safari requires. The silent switch / Ring-Silent mode is handled where Safari supports `navigator.audioSession` (iPadOS 17+). iPadOS suspends web audio when the app goes to the background, so the metronome pauses until you return.
- **Files:** export and backup open the share sheet ("Save to Files"); a web app cannot write to an arbitrary folder by itself.
- **Storage:** limited by available disk space. See "Installing on iPad" above for eviction.
- **Sync** needs network access and your Supabase project. Without them, everything stays on the device.

## Project layout

```
src/
  lib/          types, IndexedDB schema, PDF helpers, formatting, sharing
  store/        settings, UI state, library (folders, documents, import)
  i18n/         Italian and English dictionaries (centralised, typed)
  ui/           icons, logo and shared controls (sheet, menu, segmented, slider…)
  features/
    library/    library, home, search, recent, favorites, drag & drop
    reader/     reader, page rendering, split editor, tools menu
    annotate/   ink layer, toolbar, geometry, persistence, PDF export
    tools/      metronome and tuner (engines and panels)
    practice/   sessions, timers, recovery, history
    settings/   settings screen
    shell/      sidebar and toasts
  sync/         Supabase adapter, sync engine, conflict merge, backup
supabase/       database schema and policies
tests/          unit tests (Vitest) and end-to-end suite (Playwright)
```
