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
};

export type VocalTakeSetting = Pick<VocalTake, "gain" | "pan" | "offsetMs" | "muted">;

export type VocalClipPlan = {
  startSeconds: number;
  skipSeconds: number;
  endSeconds: number;
  gain: number;
  pan: number;
};

export const MAX_VOCAL_TAKES = 6;
export const MAX_VOCAL_DURATION_SECONDS = 180;

export function validateVocalTake(take: VocalTake): void {
  if (typeof take.id !== "string" || !take.id || !(take.blob instanceof Blob) || !take.blob.size) {
    throw new TypeError("Invalid or empty vocal take");
  }
  if (!Number.isFinite(take.gain) || take.gain < 0 || take.gain > 1.5 ||
      !Number.isFinite(take.pan) || take.pan < -1 || take.pan > 1 ||
      !Number.isInteger(take.offsetMs) || Math.abs(take.offsetMs) > 2000) {
    throw new RangeError("Invalid vocal take mixing controls");
  }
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
      !Number.isInteger(controls.offsetMs) || Math.abs(controls.offsetMs) > 2000) {
    throw new RangeError("Invalid vocal mix settings");
  }
  if (controls.muted || controls.gain === 0) return null;
  const startSeconds = Math.max(0, controls.offsetMs / 1000);
  const skipSeconds = Math.max(0, -controls.offsetMs / 1000);
  if (skipSeconds >= durationSeconds) return null;
  return {
    startSeconds,
    skipSeconds,
    endSeconds: startSeconds + durationSeconds - skipSeconds,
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
  };
}

/** Relative headroom, retaining voice balance while limiting additive clipping. */
export function getMixHeadroom(clipCount: number, backingOn: boolean): number {
  return 0.82 / Math.sqrt(Math.max(1, clipCount + (backingOn ? 0.6 : 0)));
}
