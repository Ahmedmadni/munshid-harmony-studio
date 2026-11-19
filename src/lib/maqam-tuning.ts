/**
 * An editable, intentionally approximate Arabic maqam pitch model.
 *
 * The intervals below are the reference 24-EDO-like steps previously embedded
 * in Munshid's own local generator, expressed here in cents. They are NOT
 * data copied from DiArMaqAr and must not be described as historically exact.
 * Authentic intonation also depends on musical lineage, jins and melodic seyir.
 */

export const MAQAM_INTERVALS_CENTS: Record<string, readonly number[]> = {
  "بياتي": [0, 150, 300, 500, 700, 800, 1000],
  "حجاز": [0, 100, 400, 500, 700, 800, 1100],
  "راست": [0, 200, 350, 500, 700, 900, 1050],
  "نهاوند": [0, 200, 300, 500, 700, 800, 1000],
  "صبا": [0, 150, 300, 400, 700, 800, 1000],
  "كرد": [0, 100, 300, 500, 700, 800, 1000],
  "عجم": [0, 200, 400, 500, 700, 900, 1100],
};

const MAQAM_DEFAULT_TONICS: Record<string, number> = {
  "بياتي": 62,  // D4
  "حجاز": 62,   // D4
  "راست": 60,   // C4
  "نهاوند": 60, // C4
  "صبا": 62,    // D4
  "كرد": 62,    // D4
  "عجم": 60,    // C4
};

const CHROMATIC_ARABIC = [
  "دو", "دو دييز", "ري", "مي بيمول", "مي", "فا",
  "فا دييز", "صول", "صول دييز", "لا", "سي بيمول", "سي",
] as const;

export const TONIC_OPTIONS = Array.from({ length: 25 }, (_, index) => {
  const midi = index + 48; // C3..C5, covering baritone and soprano ranges.
  const noteName = CHROMATIC_ARABIC[midi % 12]!;
  return { midi, label: `${noteName} ${Math.floor(midi / 12) - 1}` };
});

export type TuningSettings = {
  /** MIDI tonic number; 60 = C4, 62 = D4. */
  tonicMidi: number;
  /** Additional cents for each of the seven scale degrees, tonic stays at 0. */
  degreeAdjustmentsCents: number[];
};

export type SimpleMaqamTransition = {
  /** An experimental second scale using the same tonic, not a scholarly intiqal. */
  targetMaqam: string;
  /** First bar to use the second scale; zero-based. */
  startBar: number;
};

export function isKnownMaqam(maqam: string): boolean {
  return Object.prototype.hasOwnProperty.call(MAQAM_INTERVALS_CENTS, maqam);
}

export function getDefaultTonicMidi(maqam: string): number {
  return MAQAM_DEFAULT_TONICS[maqam] ?? 60;
}

export function defaultTuning(maqam: string): TuningSettings {
  return { tonicMidi: getDefaultTonicMidi(maqam), degreeAdjustmentsCents: [0, 0, 0, 0, 0, 0, 0] };
}

export function normalizeTuning(tuning: Partial<TuningSettings> | null | undefined, maqam: string): TuningSettings {
  const tonicMidi = Number.isInteger(tuning?.tonicMidi) &&
    (tuning?.tonicMidi ?? 0) >= 48 && (tuning?.tonicMidi ?? 0) <= 72
    ? tuning!.tonicMidi!
    : getDefaultTonicMidi(maqam);
  const raw = tuning?.degreeAdjustmentsCents;
  const degreeAdjustmentsCents = Array.from({ length: 7 }, (_, i) => {
    if (i === 0) return 0;
    const value = Array.isArray(raw) ? raw[i] : undefined;
    if (typeof value !== "number" || !Number.isFinite(value)) return 0;
    return Math.round(Math.max(-50, Math.min(50, value)));
  });
  return { tonicMidi, degreeAdjustmentsCents };
}

/** A4 = 440 Hz, accepts a fractional MIDI pitch for microtones. */
export function midiToFrequency(midi: number): number {
  if (!Number.isFinite(midi) || midi < 0 || midi > 127) {
    throw new RangeError("Invalid MIDI pitch");
  }
  return 440 * Math.pow(2, (midi - 69) / 12);
}

export function frequencyToMidiPitch(frequency: number): { midi: number; cents: number } {
  if (!Number.isFinite(frequency) || frequency <= 0) {
    throw new RangeError("Invalid frequency");
  }
  const floatingMidi = 69 + 12 * Math.log2(frequency / 440);
  const midi = Math.round(floatingMidi);
  if (midi < 0 || midi > 127) throw new RangeError("Pitch outside MIDI range");
  const cents = Math.round((floatingMidi - midi) * 100);
  return { midi, cents };
}

/** Scale steps are relative to the tonic, in cents, including user adjustments. */
export function getMaqamStepsCents(maqam: string, adjustmentsCents?: readonly number[]): number[] {
  const base = MAQAM_INTERVALS_CENTS[maqam] ?? MAQAM_INTERVALS_CENTS["نهاوند"]!;
  return base.map((value, i) => {
    if (i === 0) return value;
    const adjustment = adjustmentsCents?.[i] ?? 0;
    const safe = Number.isFinite(adjustment) ? Math.max(-50, Math.min(50, adjustment)) : 0;
    return value + safe;
  });
}

/** Return the actual played frequencies, not merely rounded MIDI note names. */
export function getMaqamFrequencies(maqam: string, tuning?: Partial<TuningSettings>): number[] {
  const safe = normalizeTuning(tuning, maqam);
  const steps = getMaqamStepsCents(maqam, safe.degreeAdjustmentsCents);
  return steps.map((cents) => midiToFrequency(safe.tonicMidi + cents / 100));
}

export function getMaqamJinsGroups(maqam: string): { label: string; degrees: number[] }[] {
  // UI grouping to help rehearse the low/high register; not a theoretical
  // identification of a source-certified jins or its historical taxonomy.
  return [
    { label: "الدرجات 1–4 (الجزء الأول)", degrees: [0, 1, 2, 3] },
    { label: "الدرجات 4–7 (الجزء الأعلى)", degrees: [3, 4, 5, 6] },
  ];
}
