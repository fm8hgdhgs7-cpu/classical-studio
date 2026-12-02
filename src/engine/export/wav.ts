let worker: Worker | null = null;
let seq = 0;
const waiting = new Map<number, (b: ArrayBuffer) => void>();

export function encodePcm(channels: Float32Array[], bitDepth: 16 | 24 | 32): Promise<ArrayBuffer> {
  if (!worker) {
    worker = new Worker(new URL('./wav.worker.ts', import.meta.url), { type: 'module' });
    worker.onmessage = (e) => { waiting.get(e.data.id)?.(e.data.data); waiting.delete(e.data.id); };
  }
  const id = ++seq;
  return new Promise((res) => { waiting.set(id, res); worker!.postMessage({ id, channels, bitDepth }, channels.map((c) => c.buffer)); });
}

export function wavHeader(dataBytes: number, sampleRate: number, channels: number, bitDepth: 16 | 24 | 32): ArrayBuffer {
  const h = new ArrayBuffer(44);
  const v = new DataView(h);
  const str = (o: number, s: string) => { for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i)); };
  const bps = bitDepth / 8;
  str(0, 'RIFF'); v.setUint32(4, 36 + dataBytes, true); str(8, 'WAVE');
  str(12, 'fmt '); v.setUint32(16, 16, true); v.setUint16(20, bitDepth === 32 ? 3 : 1, true);
  v.setUint16(22, channels, true); v.setUint32(24, sampleRate, true);
  v.setUint32(28, sampleRate * channels * bps, true); v.setUint16(32, channels * bps, true); v.setUint16(34, bitDepth, true);
  str(36, 'data'); v.setUint32(40, dataBytes, true);
  return h;
}
