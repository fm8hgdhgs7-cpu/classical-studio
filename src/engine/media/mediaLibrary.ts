/**
 * Media library: imports files into IndexedDB, keeps metadata/peaks reactive
 * and decoded AudioBuffers in memory (released when no longer needed).
 */
import { create } from 'zustand';
import { AssetsDB, requestPersistence } from '@/lib/db';
import { uid } from '@/lib/id';
import type { MediaAsset, Peaks } from '@/types/project';
import { decodeAudio } from './decode';
import { guessKind, probe } from './probe';

type LoadState = 'loading' | 'ready' | 'error' | 'none';

interface MediaState {
  assets: Record<string, MediaAsset>;
  peaks: Record<string, Peaks>;
  load: Record<string, LoadState>;
  progress: Record<string, number>;
  errors: Record<string, string>;
}

export const useMedia = create<MediaState>(() => ({ assets: {}, peaks: {}, load: {}, progress: {}, errors: {} }));

/** Decoded audio – kept outside React state (large, non-serializable). */
const buffers = new Map<string, AudioBuffer>();
const pending = new Map<string, Promise<AudioBuffer | null>>();
const objectUrls = new Map<string, string>();

export const MediaLibrary = {
  buffers,

  getBuffer: (id: string) => buffers.get(id),

  /** Loads metadata + peaks for the project's assets and starts decoding audio. */
  async loadProjectAssets(ids: string[]) {
    const assets = await AssetsDB.getMany(ids);
    useMedia.setState((s) => ({ assets: { ...s.assets, ...Object.fromEntries(assets.map((a) => [a.id, a])) } }));
    await Promise.all(assets.map(async (a) => {
      if (!useMedia.getState().peaks[a.id]) {
        const p = await AssetsDB.peaks(a.id);
        if (p) useMedia.setState((s) => ({ peaks: { ...s.peaks, [a.id]: p } }));
      }
    }));
    // decode sequentially to limit peak memory usage on iPad
    for (const a of assets) if (a.hasAudio) await MediaLibrary.ensureDecoded(a.id).catch(() => null);
  },

  /** Returns the decoded audio for an asset, decoding it (once) if needed. */
  ensureDecoded(id: string): Promise<AudioBuffer | null> {
    const b = buffers.get(id);
    if (b) return Promise.resolve(b);
    const existing = pending.get(id);
    if (existing) return existing;
    const job = (async () => {
      const asset = useMedia.getState().assets[id] ?? (await AssetsDB.get(id));
      if (!asset?.hasAudio) return null;
      setLoad(id, 'loading');
      try {
        const blob = await AssetsDB.blob(id);
        if (!blob) throw new Error('File originale non trovato nello spazio di archiviazione');
        const { buffer, peaks } = await decodeAudio(blob, id, (f) => useMedia.setState((s) => ({ progress: { ...s.progress, [id]: f } })));
        buffers.set(id, buffer);
        if (!useMedia.getState().peaks[id]) {
          useMedia.setState((s) => ({ peaks: { ...s.peaks, [id]: peaks } }));
          AssetsDB.putPeaks(peaks).catch(() => {});
        }
        setLoad(id, 'ready');
        return buffer;
      } catch (e) {
        setLoad(id, 'error', e instanceof Error ? e.message : String(e));
        throw e;
      } finally {
        pending.delete(id);
      }
    })();
    pending.set(id, job);
    return job;
  },

  async ensureAll(ids: Iterable<string>) {
    for (const id of new Set(ids)) await MediaLibrary.ensureDecoded(id).catch(() => null);
  },

  /** Frees decoded audio / object URLs not used by the open project. */
  retainOnly(ids: string[]) {
    const keep = new Set(ids);
    for (const id of [...buffers.keys()]) if (!keep.has(id)) buffers.delete(id);
    for (const [id, url] of [...objectUrls]) if (!keep.has(id)) { URL.revokeObjectURL(url); objectUrls.delete(id); }
  },

  /** Object URL of the original file (for <video> preview). */
  async objectUrl(id: string): Promise<string | null> {
    const cached = objectUrls.get(id);
    if (cached) return cached;
    const blob = await AssetsDB.blob(id);
    if (!blob) return null;
    const url = URL.createObjectURL(blob);
    objectUrls.set(id, url);
    return url;
  },

  /**
   * Imports files: stores the original, probes metadata, decodes audio and builds peaks.
   * Files are processed one at a time to keep memory usage low.
   */
  async importFiles(files: File[], onStatus?: (msg: string, i: number, n: number) => void): Promise<{ assets: MediaAsset[]; failed: { name: string; error: string }[] }> {
    void requestPersistence();
    const assets: MediaAsset[] = [];
    const failed: { name: string; error: string }[] = [];
    for (let i = 0; i < files.length; i++) {
      const file = files[i];
      onStatus?.(`Analisi di «${file.name}»`, i, files.length);
      const kind = guessKind(file);
      if (!kind) { failed.push({ name: file.name, error: 'Formato non riconosciuto' }); continue; }
      try {
        const info = await probe(file, kind);
        const asset: MediaAsset = {
          id: uid(), name: file.name.replace(/\.[^.]+$/, ''), kind: info.kind, mime: file.type, size: file.size,
          duration: info.duration, sampleRate: 0, channels: 0, hasAudio: info.hasAudio,
          width: info.width, height: info.height, fps: info.fps, thumbnail: info.thumbnail, createdAt: Date.now(),
        };
        if (!Number.isFinite(asset.duration) || asset.duration <= 0) throw new Error('Durata non valida');
        onStatus?.(`Salvataggio di «${file.name}»`, i, files.length);
        await AssetsDB.put(asset, file);
        useMedia.setState((s) => ({ assets: { ...s.assets, [asset.id]: asset } }));
        if (asset.hasAudio) {
          onStatus?.(`Decodifica audio di «${file.name}»`, i, files.length);
          try {
            const buf = await MediaLibrary.ensureDecoded(asset.id);
            if (buf) {
              asset.sampleRate = buf.sampleRate; asset.channels = buf.numberOfChannels;
              if (asset.kind === 'audio') asset.duration = Math.min(asset.duration, buf.duration) || buf.duration;
              await AssetsDB.update(asset);
              useMedia.setState((s) => ({ assets: { ...s.assets, [asset.id]: { ...asset } } }));
            }
          } catch (e) {
            if (asset.kind === 'audio') throw e;
            asset.hasAudio = false; // video whose audio can't be decoded: keep the picture
            await AssetsDB.update(asset);
          }
        }
        assets.push(asset);
      } catch (e) {
        failed.push({ name: file.name, error: e instanceof Error ? e.message : String(e) });
      }
    }
    return { assets, failed };
  },
};

function setLoad(id: string, state: LoadState, error?: string) {
  useMedia.setState((s) => ({ load: { ...s.load, [id]: state }, errors: error ? { ...s.errors, [id]: error } : s.errors }));
}
