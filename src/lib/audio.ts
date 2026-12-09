/** One shared AudioContext (Safari limits how many can exist). Created on first user gesture. */
let ctx: AudioContext | null = null;

type AudioSessionType = 'auto' | 'playback' | 'play-and-record' | 'ambient' | 'transient' | 'transient-solo';

export function audioContext() {
  if (!ctx) {
    const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    ctx = new AC({ latencyHint: 'interactive' });
  }
  if (ctx.state !== 'running') void ctx.resume();
  return ctx;
}

/**
 * iPadOS 17+: "playback" lets the metronome sound even with the silent switch on;
 * "play-and-record" is needed while the tuner listens to the microphone.
 */
export function setAudioSession(type: AudioSessionType) {
  const s = (navigator as unknown as { audioSession?: { type: AudioSessionType } }).audioSession;
  try { if (s) s.type = type; } catch { /* not supported */ }
}
