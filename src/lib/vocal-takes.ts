/**
 * Independent real vocal overdubs. A chorus layer is a separately recorded
 * microphone take, NOT a synthetic clone of the lead voice.
 */
export type VocalSegment = {
  id: string;
  sourceStartMs: number;
  durationMs: number;
  timelineStartMs: number;
  fadeInMs?: number;
  fadeOutMs?: number;
};

export type VocalTake = {
  id: string;
  name: string;
  role: "lead" | "chorus";
  blob: Blob;
  /** Live microphone effects were applied to the captured media. */
  fxAppliedOnCapture?: boolean;
  /** Per-track post-processing controls, stored with the source (non-destructive). */
  offlineFxEnabled?: boolean;
  reverbLevel?: number;
  compressionLevel?: number;
  gain: number; // 0..1.5
  pan: number; // -1 (left)..1 (right)
  offsetMs: number; // -30000..30000, positive delays the track
  muted: boolean;
  /** Removed milliseconds from the original microphone recording. */
  trimStartMs?: number;
  trimEndMs?: number;
  /** Optional individually movable non-destructive source segments. */
  segments?: VocalSegment[] | undefined;
};

export type VocalTakeSetting = Pick<VocalTake, "gain" | "pan" | "offsetMs" | "muted" | "trimStartMs" | "trimEndMs">;

export type VocalClipPlan = {
  startSeconds: number;
  skipSeconds: number;
  endSeconds: number;
  playSeconds: number;
  gain: number;
  pan: number;
};

export const MAX_VOCAL_TAKES = 6;
export const MAX_VOCAL_DURATION_SECONDS = 180;
export const MAX_TIMELINE_OFFSET_MS = 30000;
export const MAX_VOCAL_SEGMENTS = 24;

/** Build an editable segment without mutating legacy trim/offset controls.
 * Returning to the original track simply removes segments and restores its mix.
 */
export function initialVocalSegment(durationMs: number, controls: VocalTakeSetting): VocalSegment {
  const start = controls.trimStartMs ?? 0;
  const end = controls.trimEndMs ?? 0;
  const usable = durationMs - start - end;
  if (!Number.isInteger(durationMs) || durationMs > MAX_VOCAL_DURATION_SECONDS * 1000 ||
      !validTrimMs(start) || !validTrimMs(end) || usable < 80) {
    throw new RangeError("Recording too short for clip editing");
  }
  return { id: "clip-1", sourceStartMs: start, durationMs: usable, timelineStartMs: 0 };
}

export function validateSegments(segments: VocalSegment[]): void {
  if (!Array.isArray(segments) || segments.length > MAX_VOCAL_SEGMENTS) throw new RangeError("Invalid segment count");
  const ids = new Set<string>();
  for (const segment of segments) {
    if (!segment.id || ids.has(segment.id) || !Number.isInteger(segment.sourceStartMs) || segment.sourceStartMs < 0 ||
      !Number.isInteger(segment.durationMs) || segment.durationMs < 40 ||
      segment.sourceStartMs + segment.durationMs > MAX_VOCAL_DURATION_SECONDS * 1000 ||
      !Number.isInteger(segment.timelineStartMs) || segment.timelineStartMs < 0 || segment.timelineStartMs > (MAX_VOCAL_DURATION_SECONDS + 30) * 1000 ||
      !validFadeMs(segment.fadeInMs, segment.durationMs) || !validFadeMs(segment.fadeOutMs, segment.durationMs) ||
      (segment.fadeInMs ?? 0) + (segment.fadeOutMs ?? 0) > segment.durationMs) {
      throw new RangeError("Invalid segment bounds");
    }
    ids.add(segment.id);
  }
}

function validFadeMs(value: number | undefined, durationMs: number): boolean {
  return value === undefined || (Number.isInteger(value) && value >= 0 && value <= Math.min(3000, durationMs));
}

export function splitSegment(segment: VocalSegment, atMs: number): [VocalSegment, VocalSegment] {
  if (!Number.isInteger(atMs) || atMs < 40 || atMs > segment.durationMs - 40) throw new RangeError("Split must leave at least 40ms on either side");
  return [
    { ...segment, durationMs: atMs, fadeInMs: Math.min(segment.fadeInMs ?? 0, atMs), fadeOutMs: 0 },
    { ...segment, id: segment.id + "-split-" + atMs, sourceStartMs: segment.sourceStartMs + atMs, durationMs: segment.durationMs - atMs, timelineStartMs: segment.timelineStartMs + atMs, fadeInMs: 0, fadeOutMs: Math.min(segment.fadeOutMs ?? 0, segment.durationMs - atMs) },
  ];
}


export function validateVocalTake(take: VocalTake): void {
  if (typeof take.id !== "string" || !take.id || !(take.blob instanceof Blob) || !take.blob.size) {
    throw new TypeError("Invalid or empty vocal take");
  }
  if (!Number.isFinite(take.gain) || take.gain < 0 || take.gain > 1.5 ||
      !Number.isFinite(take.pan) || take.pan < -1 || take.pan > 1 ||
      !Number.isInteger(take.offsetMs) || take.offsetMs < -MAX_TIMELINE_OFFSET_MS || take.offsetMs > MAX_TIMELINE_OFFSET_MS ||
      !validTrimMs(take.trimStartMs) || !validTrimMs(take.trimEndMs) ||
      (take.offlineFxEnabled !== undefined && typeof take.offlineFxEnabled !== "boolean") ||
      !validFxLevel(take.reverbLevel) || !validFxLevel(take.compressionLevel)) {
    throw new RangeError("Invalid vocal take mixing controls");
  }
  if (take.segments !== undefined) validateSegments(take.segments);
}

function validFxLevel(value: number | undefined): boolean {
  return value === undefined || (Number.isInteger(value) && value >= 0 && value <= 100);
}

function validTrimMs(value: number | undefined): boolean {
  return value === undefined || (Number.isInteger(value) && value >= 0 && value <= MAX_VOCAL_DURATION_SECONDS * 1000);
}

export function planVocalClip(
  durationSeconds: number,
  controls: VocalTakeSetting,
): VocalClipPlan | null {
  if (!Number.isFinite(durationSeconds) || durationSeconds <= 0 ||
      durationSeconds > MAX_VOCAL_DURATION_SECONDS) {
    throw new RangeError("Invalid vocal clip duration");
  }
  if (!Number.isFinite(controls.gain) || controls.gain < 0 || controls.gain > 1.5 ||
      !Number.isFinite(controls.pan) || controls.pan < -1 || controls.pan > 1 ||
      !Number.isInteger(controls.offsetMs) || controls.offsetMs < -MAX_TIMELINE_OFFSET_MS || controls.offsetMs > MAX_TIMELINE_OFFSET_MS ||
      !validTrimMs(controls.trimStartMs) || !validTrimMs(controls.trimEndMs)) {
    throw new RangeError("Invalid vocal mix settings");
  }
  if (controls.muted || controls.gain === 0) return null;
  const trimStartSeconds = (controls.trimStartMs ?? 0) / 1000;
  const trimEndSeconds = (controls.trimEndMs ?? 0) / 1000;
  if (trimStartSeconds + trimEndSeconds >= durationSeconds - 0.02) return null;
  const startSeconds = Math.max(0, controls.offsetMs / 1000);
  const skipSeconds = trimStartSeconds + Math.max(0, -controls.offsetMs / 1000);
  const playSeconds = Math.max(0, durationSeconds - trimEndSeconds - skipSeconds);
  if (playSeconds <= 0.02) return null;
  return {
    startSeconds,
    skipSeconds,
    endSeconds: startSeconds + playSeconds,
    playSeconds,
    gain: controls.gain,
    pan: controls.pan,
  };
}

/** Convert a non-destructive clip to a playable timeline range.
 * A negative take offset only trims the portion crossing timeline zero,
 * rather than incorrectly trimming every clip in that take.
 */
export function planVocalSegment(segment: VocalSegment, controls: VocalTakeSetting): VocalClipPlan | null {
  const rawStartMs = segment.timelineStartMs + controls.offsetMs;
  const skipMs = Math.max(0, -rawStartMs);
  const playMs = segment.durationMs - skipMs;
  if (controls.muted || controls.gain === 0 || playMs <= 20) return null;
  const startSeconds = Math.max(0, rawStartMs) / 1000;
  const playSeconds = playMs / 1000;
  return {
    startSeconds,
    skipSeconds: (segment.sourceStartMs + skipMs) / 1000,
    playSeconds,
    endSeconds: startSeconds + playSeconds,
    gain: controls.gain,
    pan: controls.pan,
  };
}

export function defaultVocalTake(blob: Blob, existingCount: number, id: string): VocalTake {
  if (existingCount < 0 || existingCount >= MAX_VOCAL_TAKES) {
    throw new RangeError("Maximum simultaneous vocal takes reached");
  }
  const lead = existingCount === 0;
  return {
    id,
    name: lead ? "صوت المنشد الرئيسي" : `كورال ${existingCount}`,
    role: lead ? "lead" : "chorus",
    blob,
    gain: lead ? 1 : 0.65,
    // Alternate choruses left and right; primary voice remains centered.
    pan: lead ? 0 : existingCount % 2 === 1 ? -0.4 : 0.4,
    offsetMs: 0,
    muted: false,
    trimStartMs: 0,
    trimEndMs: 0,
  };
}

/** Relative headroom, retaining voice balance while limiting additive clipping. */
export function getMixHeadroom(clipCount: number, backingOn: boolean): number {
  return 0.82 / Math.sqrt(Math.max(1, clipCount + (backingOn ? 0.6 : 0)));
}
