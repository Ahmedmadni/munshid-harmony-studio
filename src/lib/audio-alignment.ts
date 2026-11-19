/**
 * Manual correction for export mixing. A positive offset delays the
 * accompaniment relative to the recorded voice, while a negative offset
 * advances the accompaniment by skipping its opening samples.
 *
 * This only alters the exported mix, never the live monitor path.
 */
export type BackingAlignment = { whenSeconds: number; skipSeconds: number };

export function calculateBackingAlignment(
  offsetMs: number,
  backingDurationSeconds: number,
): BackingAlignment {
  if (!Number.isFinite(offsetMs) || Math.abs(offsetMs) > 2000) {
    throw new RangeError("Offset must be within ±2000 ms");
  }
  if (!Number.isFinite(backingDurationSeconds) || backingDurationSeconds <= 0) {
    throw new RangeError("Backing duration must be positive");
  }
  if (offsetMs >= 0) return { whenSeconds: offsetMs / 1000, skipSeconds: 0 };
  return {
    whenSeconds: 0,
    skipSeconds: ((-offsetMs / 1000) % backingDurationSeconds),
  };
}
