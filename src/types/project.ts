/**
 * Core data model of Classical Studio.
 *
 * All positions and durations are expressed in seconds (float64), which gives
 * sub-sample precision for any realistic project length.
 */

export type MediaKind = 'audio' | 'video';

/** A media file imported by the user. The raw file lives in the `blobs` store. */
export interface MediaAsset {
  id: string;
  name: string;
  kind: MediaKind;
  mime: string;
  size: number;
  duration: number;
  /** Sample rate of the decoded audio (0 if the file has no audio). */
  sampleRate: number;
  channels: number;
  hasAudio: boolean;
  width?: number;
  height?: number;
  fps?: number;
  /** Small JPEG data URL (videos only). */
  thumbnail?: string;
  createdAt: number;
}

export type TrackKind = 'audio' | 'video';

export interface EqSettings {
  enabled: boolean;
  /** High-pass at 80 Hz: removes rumble, stage noise, air conditioning. */
  lowCut: boolean;
  lowGain: number; // dB, low shelf @ 120 Hz
  midGain: number; // dB, peaking
  midFreq: number; // Hz
  highGain: number; // dB, high shelf @ 6 kHz
}

export interface Clip {
  id: string;
  assetId: string;
  name: string;
  /** Position on the timeline. */
  start: number;
  /** Position inside the source media where the clip begins. */
  offset: number;
  duration: number;
  gainDb: number;
  fadeIn: number;
  fadeOut: number;
  /** Clips sharing a linkId move/trim/split together (video + its camera audio). */
  linkId?: string;
}

export interface Track {
  id: string;
  kind: TrackKind;
  name: string;
  /** Linear gain, 0 … 2 (≈ +6 dB). */
  volume: number;
  /** -1 (left) … 1 (right). */
  pan: number;
  mute: boolean;
  solo: boolean;
  eq: EqSettings;
  clips: Clip[];
  color: string;
}

/** Multicam "program" cut: from `time` on, the angle on `trackId` is shown. */
export interface Cut {
  id: string;
  time: number;
  trackId: string;
}

export interface Timeline {
  tracks: Track[];
  masterVolume: number;
  /** Used only by the video timeline. */
  cuts: Cut[];
  multicam: boolean;
}

export interface VideoSettings {
  width: number;
  height: number;
  fps: number;
}

export type TimelineKey = 'audio' | 'video';

export interface Project {
  id: string;
  name: string;
  createdAt: number;
  updatedAt: number;
  thumbnail?: string;
  assetIds: string[];
  audio: Timeline;
  video: Timeline;
  videoSettings: VideoSettings;
}

export interface Peaks {
  assetId: string;
  sampleRate: number;
  /** Source samples represented by one entry of level 0. */
  samplesPerPeak: number;
  /** levels[n] has samplesPerPeak * 4^n samples per entry. Interleaved [min,max]. */
  levels: Float32Array[];
}
