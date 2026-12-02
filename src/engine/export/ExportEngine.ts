/**
 * Export Engine.
 *
 * The mix is rendered offline in windows of WINDOW seconds (with a pre-roll so the
 * EQ filters are settled at every window boundary). This keeps memory bounded for
 * hour-long concerts and lets video export interleave audio and picture.
 */
import {
  AudioBufferSource, BufferTarget, CanvasSink, CanvasSource, Input, BlobSource, ALL_FORMATS, MovOutputFormat, Mp3OutputFormat, Mp4OutputFormat, Output,
  QUALITY_HIGH, QUALITY_MEDIUM, QUALITY_VERY_HIGH, canEncodeAudio, canEncodeVideo, type AudioCodec, type VideoCodec,
} from 'mediabunny';
import { registerMp3Encoder } from '@mediabunny/mp3-encoder';
import { buildMix } from '@/engine/audio/graph';
import { MediaLibrary } from '@/engine/media/mediaLibrary';
import { AssetsDB } from '@/lib/db';
import { activeVideoAt, timelineDuration } from '@/features/timeline/timelineOps';
import type { Project, Timeline } from '@/types/project';
import { encodePcm, wavHeader } from './wav';

const WINDOW = 10; // seconds
const PREROLL = 0.5;

export type ExportProgress = (fraction: number, label: string) => void;

export class ExportCancelled extends Error { constructor() { super('Esportazione annullata'); } }

export interface CancelToken { cancelled: boolean }

async function audioIds(tl: Timeline) {
  const ids = tl.tracks.filter((t) => t.kind === 'audio').flatMap((t) => t.clips.map((c) => c.assetId));
  await MediaLibrary.ensureAll(ids);
}

/** Renders [t0, t1) of the mix as a stereo AudioBuffer. */
export async function renderWindow(tl: Timeline, t0: number, t1: number, sampleRate: number): Promise<AudioBuffer> {
  const pre = Math.min(PREROLL, t0);
  const from = t0 - pre;
  const len = Math.max(1, Math.round((t1 - from) * sampleRate));
  const ctx = new OfflineAudioContext(2, len, sampleRate);
  buildMix(ctx, tl, MediaLibrary.buffers, from, t1);
  const rendered = await ctx.startRendering();
  const skip = Math.round(pre * sampleRate);
  if (!skip) return rendered;
  const outLen = Math.max(1, rendered.length - skip);
  const out = new AudioBuffer({ length: outLen, numberOfChannels: 2, sampleRate });
  for (let c = 0; c < 2; c++) out.copyToChannel(rendered.getChannelData(c).subarray(skip), c);
  return out;
}

function windows(duration: number, sampleRate: number) {
  // window boundaries in exact sample positions → no rounding drift over long exports
  const total = Math.round(duration * sampleRate);
  const step = WINDOW * sampleRate;
  const res: [number, number][] = [];
  for (let s = 0; s < total; s += step) res.push([s / sampleRate, Math.min(total, s + step) / sampleRate]);
  return res;
}

export async function exportWav(tl: Timeline, opts: { sampleRate: number; bitDepth: 16 | 24 | 32 }, progress: ExportProgress, cancel: CancelToken): Promise<Blob> {
  await audioIds(tl);
  const duration = timelineDuration(tl);
  if (duration <= 0) throw new Error('Il progetto è vuoto');
  const parts: BlobPart[] = [];
  let bytes = 0;
  const ws = windows(duration, opts.sampleRate);
  for (let i = 0; i < ws.length; i++) {
    if (cancel.cancelled) throw new ExportCancelled();
    const [a, b] = ws[i];
    const buf = await renderWindow(tl, a, b, opts.sampleRate);
    const want = Math.round(b * opts.sampleRate) - Math.round(a * opts.sampleRate);
    const chans = [0, 1].map((c) => buf.getChannelData(c).slice(0, want));
    const pcm = await encodePcm(chans, opts.bitDepth);
    parts.push(pcm); bytes += pcm.byteLength;
    progress((i + 1) / ws.length, 'Rendering del mix');
  }
  return new Blob([wavHeader(bytes, opts.sampleRate, 2, opts.bitDepth), ...parts], { type: 'audio/wav' });
}

let mp3Registered = false;
async function ensureMp3() {
  if (!mp3Registered && !(await canEncodeAudio('mp3'))) registerMp3Encoder();
  mp3Registered = true;
}

export async function exportMp3(tl: Timeline, opts: { sampleRate: number; bitrate: number }, progress: ExportProgress, cancel: CancelToken): Promise<Blob> {
  await audioIds(tl);
  await ensureMp3();
  const duration = timelineDuration(tl);
  if (duration <= 0) throw new Error('Il progetto è vuoto');
  const sr = opts.sampleRate > 48000 ? 48000 : opts.sampleRate; // MP3 max 48 kHz
  const output = new Output({ format: new Mp3OutputFormat(), target: new BufferTarget() });
  const src = new AudioBufferSource({ codec: 'mp3', bitrate: opts.bitrate });
  output.addAudioTrack(src);
  await output.start();
  const ws = windows(duration, sr);
  for (let i = 0; i < ws.length; i++) {
    if (cancel.cancelled) { await output.cancel(); throw new ExportCancelled(); }
    await src.add(await renderWindow(tl, ws[i][0], ws[i][1], sr));
    progress((i + 1) / ws.length, 'Codifica MP3');
  }
  await output.finalize();
  return new Blob([output.target.buffer!], { type: 'audio/mpeg' });
}

export interface VideoExportOptions { height: number; fps: number; quality: 'medium' | 'high' | 'max' }

/**
 * Picks the best codecs this device can encode.
 * Audio: AAC in MP4 when available; otherwise uncompressed PCM in a QuickTime MOV,
 * which every Apple app (Foto, QuickTime, iMovie, Final Cut) reads natively.
 */
export async function videoCodecs(width: number, height: number): Promise<{ video: VideoCodec | null; audio: AudioCodec; container: 'mp4' | 'mov' }> {
  let video: VideoCodec | null = null;
  for (const c of ['avc', 'hevc'] as VideoCodec[]) if (await canEncodeVideo(c, { width, height })) { video = c; break; }
  if (await canEncodeAudio('aac', { sampleRate: 48000, numberOfChannels: 2, bitrate: 256_000 })) return { video, audio: 'aac', container: 'mp4' };
  return { video, audio: 'pcm-s16', container: 'mov' };
}

export async function exportVideo(project: Project, opts: VideoExportOptions, progress: ExportProgress, cancel: CancelToken): Promise<Blob> {
  const tl = project.video;
  await audioIds(tl);
  const duration = timelineDuration(tl);
  if (duration <= 0) throw new Error('Il progetto è vuoto');
  const vs = project.videoSettings;
  const height = Math.round((opts.height || vs.height) / 2) * 2;
  const width = Math.round((height * vs.width) / vs.height / 2) * 2;
  const fps = opts.fps || vs.fps;
  const codecs = await videoCodecs(width, height);
  if (!codecs.video) throw new Error('Questo dispositivo non supporta la codifica video H.264/HEVC (WebCodecs). Aggiorna iPadOS/Safari.');

  const canvas = new OffscreenCanvas(width, height);
  const g = canvas.getContext('2d', { alpha: false })!;
  const output = new Output({ format: codecs.container === 'mov' ? new MovOutputFormat({ fastStart: 'in-memory' }) : new Mp4OutputFormat({ fastStart: 'in-memory' }), target: new BufferTarget() });
  const quality = opts.quality === 'max' ? QUALITY_VERY_HIGH : opts.quality === 'high' ? QUALITY_HIGH : QUALITY_MEDIUM;
  const vSrc = new CanvasSource(canvas, { codec: codecs.video, bitrate: quality, keyFrameInterval: 2 });
  output.addVideoTrack(vSrc, { frameRate: fps });
  const SR = 48000;
  const aSrc = new AudioBufferSource(codecs.audio === 'aac' ? { codec: 'aac', bitrate: 256_000 } : { codec: codecs.audio });
  output.addAudioTrack(aSrc);
  await output.start();

  // one decoder (sink) per source file, created lazily
  const sinks = new Map<string, { input: Input; sink: CanvasSink | null }>();
  const getSink = async (assetId: string) => {
    let s = sinks.get(assetId);
    if (!s) {
      const blob = await AssetsDB.blob(assetId);
      const input = new Input({ source: new BlobSource(blob!), formats: ALL_FORMATS });
      const track = await input.getPrimaryVideoTrack();
      const sink = track && (await track.canDecode()) ? new CanvasSink(track, { width, height, fit: 'contain', poolSize: 2 }) : null;
      s = { input, sink };
      sinks.set(assetId, s);
    }
    return s.sink;
  };

  const totalFrames = Math.ceil(duration * fps);
  let frame = 0;
  try {
    const ws = windows(duration, SR);
    for (let w = 0; w < ws.length; w++) {
      if (cancel.cancelled) throw new ExportCancelled();
      const [a, b] = ws[w];
      await aSrc.add(await renderWindow(tl, a, b, SR));
      // frames whose timestamp falls in [a, b)
      const lastFrame = Math.min(totalFrames, Math.ceil(b * fps - 1e-9));
      while (frame < lastFrame) {
        if (cancel.cancelled) throw new ExportCancelled();
        // group consecutive frames that come from the same clip → efficient sequential decoding
        const t = frame / fps;
        const act = activeVideoAt(tl, t);
        let runEnd = frame + 1;
        while (runEnd < lastFrame) {
          const n = activeVideoAt(tl, runEnd / fps);
          if (n?.clip.id !== act?.clip.id) break;
          runEnd++;
        }
        const sink = act ? await getSink(act.clip.assetId) : null;
        if (!act || !sink) {
          for (; frame < runEnd; frame++) { g.fillStyle = '#000'; g.fillRect(0, 0, width, height); await vSrc.add(frame / fps, 1 / fps); }
        } else {
          const clip = act.clip;
          const stamps = function* () { for (let f = frame; f < runEnd; f++) yield clip.offset + (f / fps - clip.start); };
          let f = frame;
          for await (const wc of sink.canvasesAtTimestamps(stamps())) {
            g.fillStyle = '#000'; g.fillRect(0, 0, width, height);
            if (wc) g.drawImage(wc.canvas, 0, 0);
            await vSrc.add(f / fps, 1 / fps);
            f++;
            if (f >= runEnd) break;
          }
          for (; f < runEnd; f++) await vSrc.add(f / fps, 1 / fps); // decoder returned fewer frames: repeat last
          frame = runEnd;
        }
        progress(frame / totalFrames, 'Rendering video');
      }
    }
    await output.finalize();
  } catch (e) {
    if (output.state !== 'finalized') await output.cancel().catch(() => {});
    throw e;
  } finally {
    for (const s of sinks.values()) s.input.dispose();
  }
  return new Blob([output.target.buffer!], { type: codecs.container === 'mov' ? 'video/quicktime' : 'video/mp4' });
}

/** Saves/shares a file: Share Sheet on iPad (Save to Files / Photos), download elsewhere. */
export async function deliverFile(blob: Blob, filename: string, preferShare: boolean) {
  const file = new File([blob], filename, { type: blob.type });
  if (preferShare && navigator.canShare?.({ files: [file] })) {
    try { await navigator.share({ files: [file], title: filename }); return 'shared'; }
    catch (e) { if ((e as Error).name === 'AbortError') return 'cancelled'; }
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = filename;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
  return 'downloaded';
}

