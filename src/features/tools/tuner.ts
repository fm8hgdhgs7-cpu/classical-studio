/**
 * Tuner engine: microphone → AnalyserNode → MPM pitch detection ~40 times per second.
 * Voice processing (echo cancellation, noise suppression, auto gain) is disabled: it would
 * distort the signal of a sustained instrumental note.
 */
import { create } from 'zustand';
import { audioContext, setAudioSession } from '@/lib/audio';
import { useSettings } from '@/store/settings';
import { useMetronome } from './metronome';
import { PitchSmoother, detectPitch } from './pitch';

export type TunerStatus = 'idle' | 'starting' | 'listening' | 'denied' | 'unsupported' | 'error';

export interface Reading { freq: number; midi: number; cents: number; at: number }

interface TunerState {
  status: TunerStatus;
  reading: Reading | null;
  /** Input level 0..1 (for the "listening" indicator). */
  level: number;
  start: () => Promise<void>;
  stop: () => void;
}

let stream: MediaStream | null = null;
let source: MediaStreamAudioSourceNode | null = null;
let analyser: AnalyserNode | null = null;
let raf = 0;
let lastAnalysis = 0;
const smoother = new PitchSmoother();

export const useTuner = create<TunerState>((set, get) => ({
  status: 'idle',
  reading: null,
  level: 0,

  async start() {
    if (get().status === 'listening' || get().status === 'starting') return;
    if (!navigator.mediaDevices?.getUserMedia) { set({ status: 'unsupported' }); return; }
    set({ status: 'starting' });
    try {
      setAudioSession('play-and-record');
      const ctx = audioContext();
      stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false, channelCount: 1 },
      });
      source = ctx.createMediaStreamSource(stream);
      analyser = ctx.createAnalyser();
      analyser.fftSize = 4096;
      source.connect(analyser);
      smoother.reset();
      set({ status: 'listening', reading: null });
      const buf = new Float32Array(analyser.fftSize);
      const loop = (t: number) => {
        raf = requestAnimationFrame(loop);
        if (t - lastAnalysis < 24 || !analyser) return;
        lastAnalysis = t;
        analyser.getFloatTimeDomainData(buf);
        const ref = useSettings.getState().tunerRef;
        const r = detectPitch(buf, ctx.sampleRate);
        const level = Math.min(1, (r?.rms ?? 0) * 12);
        if (r && r.clarity > 0.86 && r.rms > 0.004) {
          const s = smoother.push(r.freq, ref);
          if (s) set({ reading: { ...s, at: t }, level });
          else set({ level });
        } else {
          // Keep the last reading briefly, so the display doesn't flicker between notes.
          const prev = get().reading;
          if (prev && t - prev.at > 900) { smoother.reset(); set({ reading: null, level }); } else set({ level });
        }
      };
      raf = requestAnimationFrame(loop);
    } catch (e) {
      const name = (e as Error)?.name;
      set({ status: name === 'NotAllowedError' || name === 'SecurityError' ? 'denied' : 'error' });
      release();
    }
  },

  stop() {
    release();
    set({ status: 'idle', reading: null, level: 0 });
  },
}));

function release() {
  cancelAnimationFrame(raf);
  source?.disconnect();
  stream?.getTracks().forEach((t) => t.stop());
  stream = null; source = null; analyser = null;
  setAudioSession(useMetronome.getState().running ? 'playback' : 'auto');
}
