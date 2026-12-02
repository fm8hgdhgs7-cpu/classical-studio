/** Reads metadata (duration, tracks, resolution, fps) and makes a video thumbnail. */
import { ALL_FORMATS, BlobSource, CanvasSink, Input } from 'mediabunny';

export interface ProbeResult {
  kind: 'audio' | 'video';
  duration: number;
  hasAudio: boolean;
  width?: number;
  height?: number;
  fps?: number;
  thumbnail?: string;
}

const AUDIO_EXT = /\.(wav|wave|mp3|aac|m4a|flac|aif|aiff|caf|ogg|opus)$/i;
const VIDEO_EXT = /\.(mp4|mov|m4v|webm|mkv)$/i;

export function guessKind(file: File): 'audio' | 'video' | null {
  if (file.type.startsWith('video/') || VIDEO_EXT.test(file.name)) return 'video';
  if (file.type.startsWith('audio/') || AUDIO_EXT.test(file.name)) return 'audio';
  return null;
}

async function canvasToDataUrl(c: HTMLCanvasElement | OffscreenCanvas): Promise<string> {
  if ('toDataURL' in c) return c.toDataURL('image/jpeg', 0.75);
  const blob = await c.convertToBlob({ type: 'image/jpeg', quality: 0.75 });
  return new Promise((res) => { const r = new FileReader(); r.onload = () => res(r.result as string); r.readAsDataURL(blob); });
}

/** Fallback for formats Mediabunny can't parse/decode: let the browser do it. */
function probeWithElement(file: Blob, kind: 'audio' | 'video'): Promise<ProbeResult> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const el = document.createElement(kind);
    el.preload = 'metadata';
    el.muted = true;
    (el as HTMLVideoElement).playsInline = true;
    const done = (r: ProbeResult | Error) => { URL.revokeObjectURL(url); r instanceof Error ? reject(r) : resolve(r); };
    el.onerror = () => done(new Error('Il file non può essere letto da questo dispositivo'));
    el.onloadedmetadata = async () => {
      const res: ProbeResult = { kind, duration: el.duration, hasAudio: true };
      if (kind === 'video') {
        const v = el as HTMLVideoElement;
        res.width = v.videoWidth; res.height = v.videoHeight; res.fps = 30;
        try {
          v.currentTime = Math.min(1, v.duration / 2);
          await new Promise((r) => (v.onseeked = r));
          const c = document.createElement('canvas');
          c.width = 320; c.height = Math.round((320 * v.videoHeight) / v.videoWidth) || 180;
          c.getContext('2d')!.drawImage(v, 0, 0, c.width, c.height);
          res.thumbnail = c.toDataURL('image/jpeg', 0.75);
        } catch { /* thumbnail optional */ }
      }
      done(res);
    };
    el.src = url;
  });
}

export async function probe(file: Blob, kindHint: 'audio' | 'video'): Promise<ProbeResult> {
  const input = new Input({ source: new BlobSource(file), formats: ALL_FORMATS });
  try {
    const [v, a] = await Promise.all([input.getPrimaryVideoTrack(), input.getPrimaryAudioTrack()]);
    if (!v && !a) throw new Error('no tracks');
    const duration = await input.computeDuration();
    const res: ProbeResult = { kind: v ? 'video' : 'audio', duration, hasAudio: !!a };
    if (v) {
      res.width = v.displayWidth; res.height = v.displayHeight;
      try { res.fps = Math.round((await v.computePacketStats(120)).averagePacketRate * 100) / 100 || 30; } catch { res.fps = 30; }
      try {
        if (await v.canDecode()) {
          const sink = new CanvasSink(v, { width: 320, height: Math.round((320 * v.displayHeight) / v.displayWidth), fit: 'contain' });
          const frame = await sink.getCanvas(Math.min(1, duration / 2));
          if (frame) res.thumbnail = await canvasToDataUrl(frame.canvas);
        }
      } catch { /* thumbnail is optional */ }
      if (!res.thumbnail) {
        try { res.thumbnail = (await probeWithElement(file, 'video')).thumbnail; } catch { /* ignore */ }
      }
    }
    return res;
  } catch {
    return probeWithElement(file, kindHint);
  } finally {
    input.dispose();
  }
}
