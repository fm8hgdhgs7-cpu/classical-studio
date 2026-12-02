/**
 * Audio decoding.
 *
 * 1. Mediabunny streams the container and decodes packet by packet (WebCodecs or
 *    built-in PCM decoders). It writes straight into a pre-allocated AudioBuffer, so a
 *    large video never has to be loaded into memory as a whole.
 * 2. Fallback: the browser's decodeAudioData (reads the whole file; works on every
 *    Safari for WAV/MP3/AAC/M4A/FLAC/MOV/MP4 audio).
 */
import { ALL_FORMATS, AudioBufferSink, BlobSource, Input } from 'mediabunny';
import { getAudioContext } from '@/engine/audio/context';
import { PeakBuilder, peaksFromBuffer } from '@/engine/waveform/peaks';
import type { Peaks } from '@/types/project';

export interface DecodeResult { buffer: AudioBuffer; peaks: Peaks }
export type Progress = (fraction: number) => void;

async function decodeStreaming(blob: Blob, assetId: string, onProgress?: Progress): Promise<DecodeResult | null> {
  const input = new Input({ source: new BlobSource(blob), formats: ALL_FORMATS });
  try {
    const track = await input.getPrimaryAudioTrack();
    if (!track || !(await track.canDecode())) return null;
    const sr = track.sampleRate;
    const channels = Math.min(track.numberOfChannels, 8);
    const duration = await track.computeDuration();
    const length = Math.ceil(duration * sr) + 1;
    if (!length || length < 2) return null;
    const out = new AudioBuffer({ length, numberOfChannels: channels, sampleRate: sr });
    const pb = new PeakBuilder(length, sr, assetId);
    const sink = new AudioBufferSink(track);
    let n = 0;
    for await (const { buffer, timestamp } of sink.buffers()) {
      let pos = Math.round(timestamp * sr);
      let skip = 0;
      if (pos < 0) { skip = -pos; pos = 0; }
      const avail = Math.min(buffer.length - skip, length - pos);
      if (avail <= 0) continue;
      const chunk: Float32Array[] = [];
      for (let c = 0; c < channels; c++) {
        const src = buffer.getChannelData(Math.min(c, buffer.numberOfChannels - 1)).subarray(skip, skip + avail);
        out.copyToChannel(src, c, pos);
        chunk.push(src);
      }
      pb.add(chunk, pos);
      if (++n % 50 === 0) onProgress?.(Math.min(1, timestamp / duration));
    }
    return { buffer: out, peaks: pb.finish() };
  } finally {
    input.dispose();
  }
}

async function decodeNative(blob: Blob, assetId: string): Promise<DecodeResult> {
  const data = await blob.arrayBuffer();
  const buffer = await new Promise<AudioBuffer>((resolve, reject) => {
    // callback form for older Safari
    getAudioContext().decodeAudioData(data, resolve, (e) => reject(e ?? new Error('Formato audio non supportato da questo dispositivo')));
  });
  return { buffer, peaks: await peaksFromBuffer(buffer, assetId) };
}

export async function decodeAudio(blob: Blob, assetId: string, onProgress?: Progress): Promise<DecodeResult> {
  try {
    const r = await decodeStreaming(blob, assetId, onProgress);
    if (r) return r;
  } catch (e) {
    console.warn('Streaming decode failed, falling back to decodeAudioData', e);
  }
  return decodeNative(blob, assetId);
}
