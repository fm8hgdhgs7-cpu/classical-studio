/** mm:ss.mmm (or h:mm:ss.mmm) – precise, used in the audio editor. */
export function formatTime(t: number, ms = true): string {
  if (!Number.isFinite(t)) t = 0;
  const neg = t < -0.0005;
  t = Math.round(Math.abs(t) * 1000) / 1000; // avoid 2.9999999 → "2.999"
  const h = Math.floor(t / 3600);
  const m = Math.floor((t % 3600) / 60);
  const s = Math.floor(t % 60);
  const milli = Math.floor((t * 1000) % 1000);
  const mm = h ? String(m).padStart(2, '0') : String(m);
  let out = `${h ? h + ':' : ''}${mm}:${String(s).padStart(2, '0')}`;
  if (ms) out += '.' + String(milli).padStart(3, '0');
  return (neg ? '-' : '') + out;
}

/** hh:mm:ss:ff timecode – used in the video editor. */
export function formatTimecode(t: number, fps: number): string {
  if (!Number.isFinite(t) || t < 0) t = 0;
  const totalFrames = Math.round(t * fps);
  const f = totalFrames % Math.round(fps);
  const totalSec = Math.floor(totalFrames / Math.round(fps));
  const s = totalSec % 60;
  const m = Math.floor(totalSec / 60) % 60;
  const h = Math.floor(totalSec / 3600);
  const p = (n: number) => String(n).padStart(2, '0');
  return `${p(h)}:${p(m)}:${p(s)}:${p(f)}`;
}

/** Parses "1:23.456", "83.4", "01:02:03" into seconds. Returns null if invalid. */
export function parseTime(s: string): number | null {
  const parts = s.trim().replace(',', '.').split(':');
  if (!parts.length || parts.some((p) => p === '' || isNaN(Number(p)))) return null;
  return parts.reduce((acc, p) => acc * 60 + Number(p), 0);
}

export function formatBytes(n: number): string {
  if (n < 1024) return `${n} B`;
  const u = ['KB', 'MB', 'GB', 'TB'];
  let i = -1;
  do { n /= 1024; i++; } while (n >= 1024 && i < u.length - 1);
  return `${n.toFixed(n < 10 ? 1 : 0)} ${u[i]}`;
}

export function formatDate(ts: number): string {
  return new Intl.DateTimeFormat('it-IT', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }).format(ts);
}

export const dbToGain = (db: number) => Math.pow(10, db / 20);
export const gainToDb = (g: number) => (g <= 0.000001 ? -Infinity : 20 * Math.log10(g));
export const formatDb = (db: number) => (db === -Infinity ? '−∞ dB' : `${db > 0 ? '+' : ''}${db.toFixed(1)} dB`);
export const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
