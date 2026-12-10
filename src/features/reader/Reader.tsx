/**
 * The one shared reader (Library, Search, Recent, Favorites and Practice all open this).
 * Page turns: tap zones, horizontal swipe, Bluetooth pedal / keyboard (HID keys).
 * The neighbouring frames are already rendered off-screen, so turning a page is immediate.
 */
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useUi } from '@/store/ui';
import { useLibrary, getFileBlob } from '@/store/library';
import { useSettings } from '@/store/settings';
import { closePdf, openPdf, type PDFDocumentProxy } from '@/lib/pdf';
import { saveFile, safeName } from '@/lib/share';
import type { ViewMode } from '@/lib/types';
import { useT } from '@/i18n';
import { Icon } from '@/ui/Icons';
import { IconButton, cx } from '@/ui/controls';
import { useInk, inkFlushed } from '@/features/annotate/inkStore';
import { useTool } from '@/features/annotate/toolStore';
import { InkToolbar } from '@/features/annotate/InkToolbar';
import { penState } from '@/features/annotate/InkLayer';
import { exportAnnotatedPdf } from '@/features/annotate/exportPdf';
import { useMetronome } from '@/features/tools/metronome';
import { DocInfoSheet } from '@/features/library/DocInfoSheet';
import { PracticeReaderPill } from '@/features/practice/PracticeReaderPill';
import { PageView } from './PageView';
import { ToolMenu, type MenuTab } from './ToolMenu';
import { buildFrames, frameKey, frameOfPage, type Frame, type SplitMap } from './frames';

const TURN_MS = 190;
const MAX_ZOOM = 4;
/** Render resolution stops growing past this zoom (canvas memory on iPad). */
const MAX_RENDER_ZOOM = 3;

type Zoom = { s: number; x: number; y: number };
const NO_ZOOM: Zoom = { s: 1, x: 0, y: 0 };
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

function FrameView({ pdf, frame, w, h, zoom = 1 }: { pdf: PDFDocumentProxy; frame: Frame; w: number; h: number; zoom?: number }) {
  if (frame.length === 2) {
    return (
      <div className="flex h-full w-full">
        <div className="h-full" style={{ width: w / 2 }}><PageView pdf={pdf} seg={frame[0]} boxW={w / 2 - 1} boxH={h} align="right" zoom={zoom} /></div>
        <div className="h-full" style={{ width: w / 2 }}><PageView pdf={pdf} seg={frame[1]} boxW={w / 2 - 1} boxH={h} align="left" zoom={zoom} /></div>
      </div>
    );
  }
  return <PageView pdf={pdf} seg={frame[0]} boxW={w} boxH={h} zoom={zoom} />;
}

/** Is a key event meant for a text field or slider (and so not a page turn)? */
const isEditable = (el: EventTarget | null) => {
  const e = el as HTMLElement | null;
  if (!e) return false;
  if (e.isContentEditable) return true;
  if (e.tagName === 'TEXTAREA' || e.tagName === 'SELECT') return true;
  return e.tagName === 'INPUT' && !['button', 'checkbox', 'radio'].includes((e as HTMLInputElement).type);
};

export function Reader() {
  const t = useT();
  const req = useUi((s) => s.reader)!;
  const close = useUi((s) => s.closeReader);
  const toast = useUi((s) => s.toast);
  const doc = useLibrary((s) => s.docs.find((d) => d.id === req.docId));
  const settings = useSettings();
  const tool = useTool((s) => s.tool);
  const metronomeOn = useMetronome((s) => s.running);

  const [pdf, setPdf] = useState<PDFDocumentProxy | null>(null);
  const [failed, setFailed] = useState(false);
  const [mode, setModeState] = useState<ViewMode>(settings.defaultView);
  const [split, setSplit] = useState<SplitMap>({}); // never restored from a previous session
  const [idx, setIdx] = useState(0);
  const [chrome, setChrome] = useState(true);
  const [menu, setMenu] = useState<MenuTab | null>(null);
  const [toolbar, setToolbar] = useState(false);
  const [info, setInfo] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [range, setRange] = useState(req.range ?? null);
  const stage = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });

  // ---- Load the document and its annotation layer ----
  useEffect(() => {
    let alive = true;
    let loaded: PDFDocumentProxy | null = null;
    (async () => {
      const d = useLibrary.getState().docs.find((x) => x.id === req.docId);
      const blob = d && (await getFileBlob(d.fileId));
      if (!blob) { if (alive) setFailed(true); return; }
      await useInk.getState().load(req.docId);
      loaded = await openPdf(await blob.arrayBuffer());
      if (!alive) { void closePdf(loaded); return; }
      setPdf(loaded);
      void useLibrary.getState().markOpened(req.docId);
    })().catch((e) => { console.error(e); if (alive) setFailed(true); });
    return () => {
      alive = false;
      void inkFlushed().then(() => useInk.getState().unload());
      void closePdf(loaded);
      useTool.getState().setTool('none');
    };
  }, [req.docId]);

  const pageCount = pdf?.numPages ?? doc?.pageCount ?? 1;
  const frames = useMemo(() => buildFrames(pageCount, mode, split, range), [pageCount, mode, split, range]);
  const curPage = frames[idx]?.[0]?.page ?? 1;
  const pageRef = useRef(curPage);
  pageRef.current = curPage;

  // Initial position: the practice range start, or where the user left off.
  const positioned = useRef(false);
  useLayoutEffect(() => {
    if (!pdf || positioned.current) return;
    positioned.current = true;
    const start = req.range?.from ?? doc?.lastPage ?? 1;
    setIdx(frameOfPage(frames, Math.min(start, pdf.numPages)));
  }, [pdf, frames, req.range, doc?.lastPage]);

  // Mode / split / range changes keep the current page on screen.
  const setMode = (m: ViewMode) => { const p = pageRef.current; setModeState(m); pending.current = p; };
  const changeSplit = (s: SplitMap) => { pending.current = pageRef.current; setSplit(s); };
  const pending = useRef<number | null>(null);
  useLayoutEffect(() => {
    if (pending.current != null) { setIdx(frameOfPage(frames, pending.current)); pending.current = null; }
    else if (idx > frames.length - 1) setIdx(Math.max(0, frames.length - 1));
  }, [frames]); // eslint-disable-line

  useEffect(() => {
    if (pdf) { const id = setTimeout(() => void useLibrary.getState().setLastPage(req.docId, curPage), 400); return () => clearTimeout(id); }
  }, [curPage, pdf, req.docId]);

  // ---- Stage size ----
  useLayoutEffect(() => {
    const el = stage.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setSize({ w: Math.round(e.contentRect.width), h: Math.round(e.contentRect.height) }));
    ro.observe(el);
    return () => ro.disconnect();
  }, [pdf]);

  // ---- Page turning with a short slide ----
  const [offset, setOffset] = useState(0);
  const [animating, setAnimating] = useState(false);
  const turnDir = useRef(0);
  const turnTimer = useRef(0);
  const idxRef = useRef(idx);
  idxRef.current = idx;

  const finishTurn = useCallback(() => {
    clearTimeout(turnTimer.current);
    if (!turnDir.current) return;
    const d = turnDir.current;
    turnDir.current = 0;
    setAnimating(false);
    setOffset(0);
    idxRef.current += d;
    setIdx((i) => i + d);
  }, []);

  const turn = useCallback((dir: 1 | -1) => {
    if (turnDir.current) finishTurn(); // a fast second pedal press completes the first turn at once
    const target = idxRef.current + dir;
    if (target < 0 || target >= frames.length) return;
    if (!useSettings.getState().pageAnimation || !size.w) { setIdx(target); return; }
    turnDir.current = dir;
    setAnimating(true);
    setOffset(-dir * size.w);
    turnTimer.current = window.setTimeout(finishTurn, TURN_MS + 80);
  }, [frames.length, size.w, finishTurn]);

  const goToPage = (p: number) => setIdx(frameOfPage(frames, p));

  // ---- Zoom (pinch, two-finger pan, one-finger pan while zoomed, ⌘/trackpad wheel) ----
  const [zoom, setZoomState] = useState<Zoom>(NO_ZOOM);
  const zoomRef = useRef(zoom);
  zoomRef.current = zoom;
  const [zoomLive, setZoomLive] = useState(false); // no transition while a finger drives it
  const sizeRef = useRef(size);
  sizeRef.current = size;
  const setZoom = useCallback((z: Zoom) => {
    const { w, h } = sizeRef.current;
    const sc = clamp(z.s, 1, MAX_ZOOM);
    setZoomState({ s: sc, x: clamp(z.x, w - w * sc, 0), y: clamp(z.y, h - h * sc, 0) });
  }, []);
  /** Zoom to `next` keeping the stage point (px, py) still. */
  const zoomAt = useCallback((next: number, px: number, py: number, from = zoomRef.current) => {
    const sc = clamp(next, 1, MAX_ZOOM);
    setZoom({ s: sc, x: px - ((px - from.x) / from.s) * sc, y: py - ((py - from.y) / from.s) * sc });
  }, [setZoom]);
  const resetZoom = useCallback(() => { setZoomLive(false); setZoomState(NO_ZOOM); }, []);
  useEffect(resetZoom, [idx, mode, split, size.w, size.h, resetZoom]);
  // Re-render sharper only once the zoom settles.
  const [renderZoom, setRenderZoom] = useState(1);
  useEffect(() => {
    const id = setTimeout(() => setRenderZoom(Math.min(MAX_RENDER_ZOOM, Math.round(zoom.s * 4) / 4)), 260);
    return () => clearTimeout(id);
  }, [zoom.s]);
  const framesLen = useRef(frames.length);
  framesLen.current = frames.length;

  // ---- Bluetooth pedal / keyboard ----
  const menuRef = useRef(menu);
  menuRef.current = menu;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (isEditable(e.target) || document.querySelector('[data-modal]')) return;
      const s = useSettings.getState();
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) useInk.getState().redo(); else useInk.getState().undo();
        return;
      }
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const next = s.pedalNext.includes(e.key) || s.pedalNext.includes(e.code);
      const prev = s.pedalPrev.includes(e.key) || s.pedalPrev.includes(e.code);
      if (!next && !prev) {
        if (e.key === 'Escape' && !menuRef.current) close();
        if (e.key === 'Home' || e.key === 'End') { e.preventDefault(); finishTurn(); setIdx(e.key === 'Home' ? 0 : framesLen.current - 1); }
        return;
      }
      e.preventDefault(); // e.g. Space must not also activate a focused button
      if (e.repeat) return; // a held pedal turns one page, not ten
      turn(next ? 1 : -1);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [turn, close]);

  // ---- Touch: tap zones, swipe, two-finger tap = undo ----
  const gesture = useRef<{ id: number; x: number; y: number; t: number; drag: boolean; pan: boolean; z: Zoom; ignore: boolean; maxTouches: number; pinched: boolean } | null>(null);
  const touches = useRef(new Map<number, { x: number; y: number }>());
  const pinch = useRef<{ d0: number; mx: number; my: number; z: Zoom } | null>(null);
  const local = (e: { clientX: number; clientY: number }) => {
    const r = stage.current!.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };
  const pinchState = () => {
    const [a, b] = [...touches.current.values()];
    return { d: Math.hypot(a.x - b.x, a.y - b.y), mx: (a.x + b.x) / 2, my: (a.y + b.y) / 2 };
  };
  const onPointerDown = (e: React.PointerEvent) => {
    if (e.pointerType === 'touch') {
      if (penState.active) return; // palm resting while writing
      touches.current.set(e.pointerId, local(e));
      if (touches.current.size === 2 && !menuRef.current) {
        // Two fingers: pinch-zoom / pan. Cancel any swipe in progress.
        const p = pinchState();
        pinch.current = { d0: Math.max(1, p.d), mx: p.mx, my: p.my, z: zoomRef.current };
        setZoomLive(true);
        if (gesture.current?.drag) { setOffset(0); gesture.current.drag = false; }
      }
    }
    if (e.button > 0) return;
    if (gesture.current) { gesture.current.maxTouches = Math.max(gesture.current.maxTouches, touches.current.size); return; }
    gesture.current = { id: e.pointerId, x: e.clientX, y: e.clientY, t: performance.now(), drag: false, pan: false, z: zoomRef.current, ignore: !!menuRef.current, maxTouches: touches.current.size, pinched: false };
  };
  const onPointerMove = (e: React.PointerEvent) => {
    if (touches.current.has(e.pointerId)) touches.current.set(e.pointerId, local(e));
    const pc = pinch.current;
    if (pc && touches.current.size >= 2) {
      const p = pinchState();
      const sc = pc.z.s * (p.d / pc.d0);
      // Keep the content under the fingers' midpoint, and follow the midpoint as it moves.
      const cx = (pc.mx - pc.z.x) / pc.z.s, cy = (pc.my - pc.z.y) / pc.z.s;
      setZoom({ s: sc, x: p.mx - cx * clamp(sc, 1, MAX_ZOOM), y: p.my - cy * clamp(sc, 1, MAX_ZOOM) });
      if (gesture.current && (Math.abs(p.d - pc.d0) > 10 || Math.hypot(p.mx - pc.mx, p.my - pc.my) > 10)) gesture.current.pinched = true;
      return;
    }
    const g = gesture.current;
    if (!g || g.id !== e.pointerId || g.ignore || g.maxTouches > 1) return;
    const dx = e.clientX - g.x, dy = e.clientY - g.y;
    if (zoomRef.current.s > 1.01) {
      // Zoomed in: one finger (or the mouse) moves around the page instead of turning it.
      if (!g.pan && Math.hypot(dx, dy) > 6) { g.pan = true; setZoomLive(true); }
      if (g.pan) setZoom({ s: g.z.s, x: g.z.x + dx, y: g.z.y + dy });
      return;
    }
    if (!g.drag && settings.swipeToTurn && Math.abs(dx) > 12 && Math.abs(dx) > Math.abs(dy) * 1.2) {
      if (turnDir.current) finishTurn();
      g.drag = true;
    }
    if (g.drag) {
      const blocked = (dx > 0 && idx === 0) || (dx < 0 && idx >= frames.length - 1);
      setOffset(blocked ? dx * 0.25 : dx);
    }
  };
  const endPinch = () => {
    if (pinch.current && touches.current.size < 2) {
      pinch.current = null;
      setZoomLive(false);
      if (zoomRef.current.s < 1.06) resetZoom();
    }
  };
  const onPointerUp = (e: React.PointerEvent) => {
    touches.current.delete(e.pointerId);
    endPinch();
    const g = gesture.current;
    if (!g) return;
    if (g.id !== e.pointerId) return;
    gesture.current = null;
    if (g.ignore || g.pinched) return;
    if (g.pan) { setZoomLive(false); return; }
    const dt = performance.now() - g.t;
    const dx = e.clientX - g.x, dy = e.clientY - g.y;
    if (g.drag) {
      const v = dx / Math.max(1, dt);
      const dir = dx < -size.w * 0.18 || v < -0.45 ? 1 : dx > size.w * 0.18 || v > 0.45 ? -1 : 0;
      const ok = dir !== 0 && idx + dir >= 0 && idx + dir < frames.length;
      setAnimating(true);
      if (ok) {
        turnDir.current = dir;
        setOffset(-dir * size.w);
        turnTimer.current = window.setTimeout(finishTurn, TURN_MS + 80);
      } else {
        setOffset(0);
        setTimeout(() => setAnimating(false), TURN_MS);
      }
      return;
    }
    if (Math.hypot(dx, dy) > 14 || dt > 450) return;
    if (g.maxTouches >= 2) {
      if (useTool.getState().tool !== 'none') useInk.getState().undo();
      return;
    }
    const rect = stage.current!.getBoundingClientRect();
    const fx = (e.clientX - rect.left) / rect.width;
    if (zoomRef.current.s > 1.01) { setChrome((c) => !c); return; } // no accidental turns while zoomed
    if (settings.tapToTurn && fx < 0.3) turn(-1);
    else if (settings.tapToTurn && fx > 0.7) turn(1);
    else setChrome((c) => !c);
  };
  const onPointerCancel = (e: React.PointerEvent) => {
    touches.current.delete(e.pointerId);
    endPinch();
    if (gesture.current?.id === e.pointerId) { gesture.current = null; setOffset(0); }
  };

  // Trackpad pinch / ⌘-scroll zooms at the pointer; plain scrolling pans a zoomed page.
  useEffect(() => {
    const el = stage.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      const r = el.getBoundingClientRect();
      if (e.ctrlKey || e.metaKey) {
        e.preventDefault();
        setZoomLive(true);
        zoomAt(zoomRef.current.s * Math.exp(-e.deltaY * 0.01), e.clientX - r.left, e.clientY - r.top);
      } else if (zoomRef.current.s > 1.01) {
        e.preventDefault();
        setZoomLive(true);
        const z = zoomRef.current;
        setZoom({ ...z, x: z.x - e.deltaX, y: z.y - e.deltaY });
      }
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, [pdf, zoomAt, setZoom]);

  // ---- Actions ----
  const doExport = async () => {
    if (!doc) return;
    setExporting(true);
    try {
      const blob = await exportAnnotatedPdf(doc);
      const r = await saveFile(blob, `${safeName(doc.name)} – ${t('doc.annotatedSuffix')}.pdf`);
      if (r !== 'cancelled') toast({ kind: 'success', text: t('doc.exported') });
    } catch (e) {
      console.error(e);
      toast({ kind: 'error', text: t('doc.exportFailed') });
    } finally {
      setExporting(false);
    }
  };

  const openAnnotate = () => {
    if (useTool.getState().tool === 'none') useTool.getState().setTool(useTool.getState().last);
    setToolbar(true);
    setChrome(true);
  };
  const closeAnnotate = () => { useTool.getState().setTool('none'); setToolbar(false); };

  if (failed || !doc) {
    return (
      <div className="fixed inset-0 z-50 flex flex-col items-center justify-center gap-3 bg-[var(--reader-bg)]">
        <Icon name="warning" size={32} className="text-warning" />
        <div className="text-[16px] font-semibold">{t('reader.openFailed')}</div>
        <button type="button" className="press text-accent" onClick={close}>{t('common.back')}</button>
      </div>
    );
  }

  const W = size.w, H = size.h;
  const visible = [-1, 0, 1].map((k) => ({ k, f: frames[idx + k] })).filter((x) => x.f);
  const pageLabel = (() => {
    const f = frames[idx];
    if (!f) return '';
    const pages = f.map((s) => s.page);
    const seg = mode === 'split' && f.length === 1 && split[f[0].page] != null ? (f[0].y0 === 0 ? ' ▴' : ' ▾') : '';
    return `${pages.join('–')}${seg} / ${pageCount}`;
  })();

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-[var(--reader-bg)]" data-reader>
      {/* Top bar (hidden in full-screen reading) */}
      <header className={cx('glass safe-top relative z-30 shrink-0 border-x-0 border-t-0 transition-[margin,opacity] duration-200', chrome ? 'opacity-100' : 'pointer-events-none -mt-[calc(env(safe-area-inset-top)+56px)] opacity-0')}>
        <div className="flex h-14 items-center gap-1 px-2">
          <IconButton label={t('common.back')} onClick={close}><Icon name="back" /></IconButton>
          <div className="min-w-0 flex-1 px-1">
            <div className="truncate text-[15px] font-semibold">{doc.name}</div>
            <div className="truncate text-[12px] text-fg2">
              {[doc.composer, pageLabel].filter(Boolean).join(' · ')}
              {range && <button type="button" className="ml-2 text-accent" onClick={() => { pending.current = pageRef.current; setRange(null); }}>{t('reader.showAllPages')}</button>}
            </div>
          </div>
          {req.fromPractice && <PracticeReaderPill />}
          {metronomeOn && (
            <button type="button" onClick={() => setMenu('metronome')} className="press flex h-9 items-center gap-1.5 rounded-full bg-accent-soft px-3 text-[13px] font-semibold text-accent" aria-label={t('menu.metronome')}>
              <span className="h-2 w-2 animate-pulse rounded-full bg-accent" />{useMetronome.getState().bpm}
            </button>
          )}
          <div className="hidden items-center sm:flex">
            <IconButton label={t('view.single')} active={mode === 'single'} onClick={() => setMode('single')}><Icon name="single" size={20} /></IconButton>
            <IconButton label={t('view.double')} active={mode === 'double'} onClick={() => setMode('double')}><Icon name="double" size={20} /></IconButton>
            <IconButton label={t('view.split')} active={mode === 'split'} onClick={() => { setMode(mode === 'split' ? settings.defaultView : 'split'); if (mode !== 'split' && !Object.keys(split).length) setMenu('view'); }}><Icon name="split" size={20} /></IconButton>
          </div>
          <IconButton label={t('menu.annotate')} active={toolbar} onClick={() => (toolbar ? closeAnnotate() : openAnnotate())}><Icon name="pencil" /></IconButton>
          <IconButton label={t('menu.title')} active={!!menu} data-menu-trigger onClick={() => setMenu(menu ? null : 'metronome')}><Icon name="ellipsis" /></IconButton>
        </div>
      </header>

      {/* Stage */}
      <div
        ref={stage}
        className="reader-stage relative min-h-0 flex-1 overflow-hidden"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerCancel}
        onContextMenu={(e) => e.preventDefault()}
      >
        {pdf && W > 0 && (
          <div
            className="absolute inset-0"
            style={{ transform: `translate3d(${offset}px,0,0)`, transition: animating ? `transform ${TURN_MS}ms cubic-bezier(.25,.8,.3,1)` : 'none' }}
            onTransitionEnd={(e) => { if (e.target === e.currentTarget) finishTurn(); }}
          >
            {visible.map(({ k, f }) => (
              <div key={frameKey(f)} className="absolute top-0 h-full py-2" style={{
                left: k * W, width: W,
                ...(k === 0 && zoom.s !== 1 ? { transform: `translate3d(${zoom.x}px,${zoom.y}px,0) scale(${zoom.s})`, transformOrigin: '0 0' } : {}),
                transition: k === 0 && !zoomLive ? 'transform 180ms ease-out' : undefined,
              }} aria-hidden={k !== 0} data-frame-current={k === 0 || undefined}>
                <FrameView pdf={pdf} frame={f} w={W} h={H - 16} zoom={k === 0 ? renderZoom : 1} />
              </div>
            ))}
          </div>
        )}
        {!pdf && <div className="absolute inset-0 flex items-center justify-center text-fg2">{t('common.loading')}</div>}
      </div>

      {/* Zoom level; tap to see the whole page again */}
      {zoom.s > 1.01 && (
        <button type="button" onClick={resetZoom} aria-label={t('reader.zoomReset')}
          className={cx('glass-strong press absolute left-1/2 z-30 flex h-9 -translate-x-1/2 items-center gap-1.5 rounded-full px-3.5 text-[13px] font-semibold tabular', chrome ? 'bottom-[calc(env(safe-area-inset-bottom)+16px)]' : 'bottom-[calc(env(safe-area-inset-bottom)+40px)]')}>
          <Icon name="search" size={15} />{Math.round(zoom.s * 100)}%<Icon name="close" size={14} className="text-fg2" />
        </button>
      )}

      {/* Bottom page indicator when the chrome is hidden */}
      {!chrome && (
        <div className="pointer-events-none absolute bottom-[calc(env(safe-area-inset-bottom)+10px)] left-1/2 z-20 -translate-x-1/2 rounded-full bg-black/35 px-3 py-1 text-[12px] font-medium text-white tabular">{pageLabel}</div>
      )}

      {toolbar && chrome && <InkToolbar onClose={closeAnnotate} />}
      {toolbar && !chrome && (
        <button type="button" onClick={() => useTool.getState().toggleEraser()} aria-label={t('ink.toggleEraser')}
          className={cx('glass-strong press absolute right-4 bottom-[calc(env(safe-area-inset-bottom)+16px)] z-30 flex h-14 w-14 items-center justify-center rounded-full', tool === 'eraser' && 'text-accent')}>
          <Icon name={tool === 'eraser' ? 'eraser' : tool === 'highlighter' ? 'highlighter' : 'pencil'} size={24} />
        </button>
      )}

      {menu && pdf && (
        <ToolMenu
          tab={menu} setTab={setMenu} onClose={() => setMenu(null)}
          pdf={pdf} page={curPage} pageCount={pageCount}
          mode={mode} setMode={setMode} split={split} setSplit={changeSplit}
          onGoTo={goToPage} onExport={() => void doExport()} exporting={exporting}
          onInfo={() => { setMenu(null); setInfo(true); }}
          onAnnotate={() => { setMenu(null); openAnnotate(); }}
        />
      )}
      <DocInfoSheet docId={info ? doc.id : null} onClose={() => setInfo(false)} />
    </div>
  );
}
