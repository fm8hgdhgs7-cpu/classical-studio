/// <reference lib="webworker" />
/**
 * Audio alignment worker.
 *  coarse: onset envelopes (100 Hz) cross-correlated with FFT → lag ±10 ms
 *  fine:   raw waveform (24 kHz) correlated directly around the coarse lag,
 *          parabolic interpolation → sub-sample precision
 */

function fft(re: Float64Array, im: Float64Array, inverse: boolean) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) { [re[i], re[j]] = [re[j], re[i]]; [im[i], im[j]] = [im[j], im[i]]; }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const ang = ((inverse ? 2 : -2) * Math.PI) / len;
    const wr = Math.cos(ang), wi = Math.sin(ang);
    for (let i = 0; i < n; i += len) {
      let cr = 1, ci = 0;
      for (let k = 0; k < len / 2; k++) {
        const a = i + k, b = a + len / 2;
        const xr = re[b] * cr - im[b] * ci, xi = re[b] * ci + im[b] * cr;
        re[b] = re[a] - xr; im[b] = im[a] - xi; re[a] += xr; im[a] += xi;
        const t = cr * wr - ci * wi; ci = cr * wi + ci * wr; cr = t;
      }
    }
  }
  if (inverse) for (let i = 0; i < n; i++) { re[i] /= n; im[i] /= n; }
}

/** Onset-strength envelope: log-energy per 10 ms frame, half-wave rectified derivative. */
function envelope(x: Float32Array, rate: number): Float64Array {
  const hop = Math.round(rate / 100);
  const n = Math.floor(x.length / hop);
  const e = new Float64Array(n);
  let prev = 0;
  for (let i = 0; i < n; i++) {
    let s = 0;
    for (let j = i * hop; j < (i + 1) * hop; j++) s += x[j] * x[j];
    const v = Math.log10(1e-9 + s / hop);
    e[i] = i ? Math.max(0, v - prev) : 0;
    prev = v;
  }
  // zero-mean, unit-variance
  let m = 0; for (const v of e) m += v; m /= n || 1;
  let sd = 0; for (let i = 0; i < n; i++) { e[i] -= m; sd += e[i] * e[i]; }
  sd = Math.sqrt(sd / (n || 1)) || 1;
  for (let i = 0; i < n; i++) e[i] /= sd;
  return e;
}

function coarse(ref: Float32Array, tgt: Float32Array, rate: number) {
  const a = envelope(ref, rate), b = envelope(tgt, rate);
  let N = 1; while (N < a.length + b.length) N <<= 1;
  const ar = new Float64Array(N), ai = new Float64Array(N), br = new Float64Array(N), bi = new Float64Array(N);
  ar.set(a); br.set(b);
  fft(ar, ai, false); fft(br, bi, false);
  for (let i = 0; i < N; i++) { // A * conj(B)
    const r = ar[i] * br[i] + ai[i] * bi[i];
    const im = ai[i] * br[i] - ar[i] * bi[i];
    ar[i] = r; ai[i] = im;
  }
  fft(ar, ai, true);
  // valid lags: -(b.length-1) .. a.length-1
  let best = -Infinity, bestK = 0, sum = 0, sum2 = 0, cnt = 0;
  for (let k = -(b.length - 1); k < a.length; k++) {
    const v = ar[(k + N) % N];
    sum += v; sum2 += v * v; cnt++;
    if (v > best) { best = v; bestK = k; }
  }
  const mean = sum / cnt, std = Math.sqrt(Math.max(1e-12, sum2 / cnt - mean * mean));
  const psr = (best - mean) / std; // peak-to-sidelobe ratio
  return { lag: bestK / 100, psr };
}

/** Direct normalized cross-correlation of ref vs tgt over lags [-maxLag, maxLag] samples. */
function fine(ref: Float32Array, tgt: Float32Array, center: number, maxLag: number) {
  // tgt[n] should match ref[n + center + lag]
  let best = -Infinity, bestL = 0;
  const vals = new Float64Array(2 * maxLag + 1);
  let tgtEnergy = 0; for (const v of tgt) tgtEnergy += v * v;
  for (let l = -maxLag; l <= maxLag; l++) {
    const off = center + l;
    let s = 0, e = 0;
    const n0 = Math.max(0, -off), n1 = Math.min(tgt.length, ref.length - off);
    for (let n = n0; n < n1; n++) { const r = ref[n + off]; s += r * tgt[n]; e += r * r; }
    const v = s / Math.sqrt((e || 1e-12) * (tgtEnergy || 1e-12));
    vals[l + maxLag] = v;
    if (v > best) { best = v; bestL = l; }
  }
  // parabolic interpolation for sub-sample precision
  const i = bestL + maxLag;
  let frac = 0;
  if (i > 0 && i < vals.length - 1) {
    const y0 = vals[i - 1], y1 = vals[i], y2 = vals[i + 1];
    const d = y0 - 2 * y1 + y2;
    if (d !== 0) frac = (0.5 * (y0 - y2)) / d;
  }
  return { lag: center + bestL + frac, corr: best };
}

self.onmessage = (ev: MessageEvent) => {
  const m = ev.data;
  try {
    if (m.type === 'coarse') {
      const r = coarse(m.ref, m.tgt, m.rate);
      self.postMessage({ id: m.id, ok: true, result: r });
    } else if (m.type === 'fine') {
      const r = fine(m.ref, m.tgt, m.center, m.maxLag);
      self.postMessage({ id: m.id, ok: true, result: r });
    }
  } catch (e) {
    self.postMessage({ id: m.id, ok: false, error: String(e) });
  }
};
