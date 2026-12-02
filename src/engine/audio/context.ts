/** Shared AudioContext, created lazily (iOS requires a user gesture to start audio). */
let ctx: AudioContext | null = null;

export function getAudioContext(): AudioContext {
  if (!ctx) {
    // Ask iOS to treat us as a media player: audio plays even with the ring/silent switch on.
    const nav = navigator as Navigator & { audioSession?: { type: string } };
    try { if (nav.audioSession) nav.audioSession.type = 'playback'; } catch { /* not supported */ }
    ctx = new AudioContext({ latencyHint: 'playback' });
  }
  return ctx;
}

/** Must be called from inside a user gesture handler at least once on iOS. */
export async function unlockAudio() {
  const c = getAudioContext();
  if (c.state !== 'running') await c.resume();
}
