import { validateVocalTake, type VocalTake } from "./vocal-takes.ts";

/**
 * A solo audition is temporary. It must never modify the track or the final
 * export mix. Normalizing the solo timeline avoids long silent lead-ins.
 */
export function prepareSoloAuditionTake(take: VocalTake): VocalTake {
  validateVocalTake(take);
  const earliest = take.segments?.length
    ? Math.min(...take.segments.map((segment) => segment.timelineStartMs))
    : 0;
  return {
    ...take,
    muted: false,
    gain: take.gain > 0 ? take.gain : 1,
    offsetMs: 0,
    segments: take.segments?.map((segment) => ({
      ...segment,
      timelineStartMs: segment.timelineStartMs - earliest,
    })),
  };
}
