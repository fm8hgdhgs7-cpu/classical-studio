import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { AudioEngine } from './AudioEngine';

export function usePlaying() {
  return useSyncExternalStore((l) => AudioEngine.subscribe(l), () => AudioEngine.playing);
}

/** Runs `cb` every animation frame (cb receives the current visual position). */
export function useRaf(cb: (pos: number) => void) {
  const ref = useRef(cb);
  ref.current = cb;
  useEffect(() => {
    let id = 0;
    const tick = () => { ref.current(AudioEngine.visualPosition()); id = requestAnimationFrame(tick); };
    id = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(id);
  }, []);
}

/** Position as React state, refreshed ~30×/s (for time displays). */
export function usePosition() {
  const [pos, setPos] = useState(AudioEngine.position);
  const last = useRef(0);
  useRaf((p) => {
    const now = performance.now();
    if (now - last.current > 33 && p !== pos) { last.current = now; setPos(p); }
  });
  return pos;
}
