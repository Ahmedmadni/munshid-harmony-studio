/**
 * Independent real vocal overdubs. A chorus layer is a separately recorded
 * microphone take, NOT a synthetic clone of the lead voice.
 */
export type VocalTake = {
  id: string;
  name: string;
  role: "lead" | "chorus";
  blob: Blob;
  gain: number; // 0..1.5
  pan: number; // -1 (left)..1 (right)
  offsetMs: number; // -2000..2000, positive delays the track
  muted: boolean;
  /** Removed milliseconds from the original microphone recording. */
  trimStartMs?: number;
  trimEndMs?: number;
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

export function validateVocalTake(take: VocalTake): void {
  if (typeof take.id !== "string" || !take.id || !(take.blob instanceof Blob) || !take.blob.size) {
    throw new TypeError("Invalid or empty vocal take");
  }
  if (!Number.isFinite(take.gain) || take.gain < 0 || take.gain > 1.5 ||
      !Number.isFinite(take.pan) || take.pan < -1 || take.pan > 1 ||
      !Number.isInteger(take.offsetMs) || take.offsetMs < -MAX_TIMELINE_OFFSET_MS || take.offsetMs > MAX_TIMELINE_OFFSET_MS ||
      !validTrimMs(take.trimStartMs) || !validTrimMs(take.trimEndMs)) {
    throw new RangeError("Invalid vocal take mixing controls");
  }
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
