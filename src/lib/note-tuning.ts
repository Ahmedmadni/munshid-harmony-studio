/**
 * Per-note expressive cents for the manual grid.
 * The existing NOTES array already carries its base microtonal frequency;
 * this correction is applied consistently in live playback and WAV rendering.
 */
export function applyNoteCents(frequency: number, correctionCents: number): number {
  if (!Number.isFinite(frequency) || frequency <= 0 ||
      !Number.isFinite(correctionCents) || Math.abs(correctionCents) > 100) {
    throw new RangeError("Invalid manual note tuning");
  }
  return frequency * Math.pow(2, correctionCents / 1200);
}

/** The existing quarter-tone notes are encoded as a natural MIDI note -50 cents. */
export function manualMidiCents(isHalfFlat: boolean, correctionCents: number): number {
  if (!Number.isFinite(correctionCents) || Math.abs(correctionCents) > 100) {
    throw new RangeError("Invalid MIDI cents correction");
  }
  return (isHalfFlat ? -50 : 0) + correctionCents;
}
