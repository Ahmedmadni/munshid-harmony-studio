import { planVocalSegment, type VocalClipPlan, type VocalTake } from "./vocal-takes.ts";

/**
 * Skip source decoding and offline FX for tracks that contribute no samples.
 * Validation belongs to the caller; this is only a cheap render preflight.
 */
export function getRenderableTakeIndices(takes: VocalTake[], previewEndSeconds?: number): number[] {
  const indices: number[] = [];
  for (let index = 0; index < takes.length; index++) {
    const take = takes[index]!;
    if (take.muted || take.gain <= 0) continue;
    if (take.segments) {
      if (!take.segments.some((segment) => {
        const plan = planVocalSegment(segment, take);
        return plan && (previewEndSeconds === undefined || plan.startSeconds < previewEndSeconds);
      })) continue;
    } else if (previewEndSeconds !== undefined && Math.max(0, take.offsetMs / 1000) >= previewEndSeconds) {
      continue;
    }
    indices.push(index);
  }
  return indices;
}

/** Limit an audition timeline to a short segment without changing source takes. */
export function clampMixPreviewSeconds(seconds: number | undefined): number | undefined {
  if (seconds === undefined) return undefined;
  if (!Number.isInteger(seconds) || seconds < 5 || seconds > 45) {
    throw new RangeError("Audio preview must be between 5 and 45 seconds");
  }
  return seconds;
}

/** Restrict the rendered audio window while retaining the original source offset. */
export function limitPlanToPreview(plan: VocalClipPlan, previewEndSeconds: number): VocalClipPlan | null {
  if (!Number.isFinite(previewEndSeconds) || previewEndSeconds <= 0) {
    throw new RangeError("Invalid preview end time");
  }
  const playSeconds = Math.min(plan.playSeconds, previewEndSeconds - plan.startSeconds);
  if (playSeconds <= 0.02) return null;
  return { ...plan, playSeconds, endSeconds: plan.startSeconds + playSeconds };
}

/**
 * Audio effects in a short preview need only this source window, not the
 * entire decoded recording. A small preroll lets compressor/EQ settle before
 * the audible part; the full export path still renders the whole track.
 */
export function planPreviewFxWindow(plan: VocalClipPlan, prerollSeconds = 0.25): {
  startSeconds: number;
  durationSeconds: number;
  skipSeconds: number;
} {
  if (!Number.isFinite(plan.skipSeconds) || plan.skipSeconds < 0 ||
      !Number.isFinite(plan.playSeconds) || plan.playSeconds <= 0 ||
      !Number.isFinite(prerollSeconds) || prerollSeconds < 0 || prerollSeconds > 1) {
    throw new RangeError("Invalid preview FX window");
  }
  const pre = Math.min(prerollSeconds, plan.skipSeconds);
  return {
    startSeconds: plan.skipSeconds - pre,
    durationSeconds: plan.playSeconds + pre,
    skipSeconds: pre,
  };
}
