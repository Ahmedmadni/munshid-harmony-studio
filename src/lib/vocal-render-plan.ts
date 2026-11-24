import { planVocalSegment, type VocalClipPlan, type VocalTake } from "./vocal-takes.ts";

/**
 * Skip source decoding and offline FX for tracks that contribute no samples.
 * Validation belongs to the caller; this is only a cheap render preflight.
 */
export function getRenderableTakeIndices(takes: VocalTake[]): number[] {
  const indices: number[] = [];
  for (let index = 0; index < takes.length; index++) {
    const take = takes[index]!;
    if (take.muted || take.gain <= 0) continue;
    if (take.segments && !take.segments.some((segment) => planVocalSegment(segment, take))) continue;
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
