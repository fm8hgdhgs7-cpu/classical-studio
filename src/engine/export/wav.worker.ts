/// <reference lib="webworker" />
/** Converts float PCM blocks to interleaved 16/24-bit integer or 32-bit float PCM (with TPDF dither). */
self.onmessage = (ev: MessageEvent) => {
  const { id, channels, bitDepth } = ev.data as { id: number; channels: Float32Array[]; bitDepth: 16 | 24 | 32 };
  const n = channels[0].length, nc = channels.length;
  const bps = bitDepth / 8;
  const out = new ArrayBuffer(n * nc * bps);
  const view = new DataView(out);
  let o = 0;
  const max = bitDepth === 16 ? 32767 : 8388607;
  const dither = bitDepth === 16 ? 1 / 32768 : 0;
  for (let i = 0; i < n; i++) {
    for (let c = 0; c < nc; c++) {
      let v = channels[c][i];
      if (bitDepth === 32) { view.setFloat32(o, v, true); o += 4; continue; }
      if (dither) v += (Math.random() - Math.random()) * dither;
      v = Math.max(-1, Math.min(1, v));
      const s = Math.round(v * max);
      if (bitDepth === 16) { view.setInt16(o, s, true); o += 2; }
      else { view.setUint8(o, s & 0xff); view.setUint8(o + 1, (s >> 8) & 0xff); view.setUint8(o + 2, (s >> 16) & 0xff); o += 3; }
    }
  }
  self.postMessage({ id, data: out }, [out]);
};
