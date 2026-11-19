/**
 * توليد مقطوعة محلياً مع تنويع عشوائي وإيقاع متزن.
 * Local instrumental synthesis with seeded variation and a steady iqaa.
 */

import { getRhythm, renderPercussion, type PercType } from "./def-engine.ts";
import {
  getMaqamStepsCents,
  isKnownMaqam,
  midiToFrequency,
  normalizeTuning,
  type SimpleMaqamTransition,
} from "./maqam-tuning.ts";
import { arrangementBarAtTime, buildArrangementPlan, canSoundAtBeat } from "./nasheed-arrangement.ts";
import type { NasheedProject } from "./nasheed-project.ts";

/** أنماط مدد النغمات لكل مقام (بوحدة الضربة) / note-length patterns per maqam */
const MELODY_PATTERNS: Record<string, number[]> = {
  راست: [0.5, 0.25, 0.75, 0.5, 0.25, 0.5, 0.75, 0.25],
  بياتي: [0.75, 0.25, 0.5, 0.75, 0.25, 0.5, 0.25, 0.75],
  حجاز: [0.5, 0.75, 0.25, 0.5, 0.75, 0.25, 0.5, 0.75],
  نهاوند: [0.5, 0.5, 0.25, 0.75, 0.5, 0.25, 0.5, 0.75],
  صبا: [0.75, 0.5, 0.25, 0.5, 0.75, 0.5, 0.25, 0.5],
  كرد: [0.25, 0.75, 0.5, 0.5, 0.25, 0.75, 0.5, 0.5],
  عجم: [0.5, 0.25, 0.5, 0.75, 0.5, 0.5, 0.25, 0.75],
};

const TIMBRE: Record<string, { partials: number[]; decay: number }> = {
  oud: { partials: [1, 0.5, 0.28, 0.12], decay: 5 },
  qanun: { partials: [1, 0.35, 0.4, 0.2], decay: 7 },
  piano: { partials: [1, 0.3, 0.15, 0.07], decay: 4 },
  electronic: { partials: [1, 0.6, 0.2, 0.45], decay: 2.2 },
  nay: { partials: [1, 0.12, 0.35, 0.05], decay: 1.1 },
};

/** مولّد عشوائي قابل للبذرة / seeded PRNG so a seed reproduces a melody */
function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export type MelodyNote = {
  /** Relative pitch in semitones, including fractional microtones. */
  degree: number;
  beats: number;
  velocity: number;
  maqam: string;
  bar: number;
  scaleIndex: number;
};

export type MelodyOptions = {
  degreeAdjustmentsCents?: readonly number[];
  transition?: SimpleMaqamTransition | null;
  /** Finish each structured section on the tonic, before moving onward. */
  cadenceBars?: readonly number[];
};

/**
 * Make a repeatable rehearsal melody from approximate degrees.
 * A transition is an experimental scale switch using the SAME tonic.
 * It is not a certified historical modulation pathway (intiqal).
 */
export function generateMelody(
  maqam: string,
  seed: number,
  bars = 8,
  options: MelodyOptions = {},
): MelodyNote[] {
  if (!Number.isInteger(bars) || bars < 1 || bars > 400) {
    throw new RangeError("Invalid number of bars");
  }
  const baseMaqam = isKnownMaqam(maqam) ? maqam : "نهاوند";
  const transition = options.transition && isKnownMaqam(options.transition.targetMaqam) &&
    Number.isInteger(options.transition.startBar) &&
    options.transition.startBar >= 1 && options.transition.startBar < bars
    ? options.transition
    : null;
  const rand = mulberry32(seed);
  const notes: MelodyNote[] = [];
  const cadenceBars = new Set(options.cadenceBars ?? []);
  let index = Math.floor(rand() * 7);

  for (let bar = 0; bar < bars; bar++) {
    const currentMaqam = transition && bar >= transition.startBar ? transition.targetMaqam : baseMaqam;
    const scale = getMaqamStepsCents(
      currentMaqam,
      currentMaqam === baseMaqam ? options.degreeAdjustmentsCents : undefined,
    ).map((cents) => cents / 100);
    const pattern = MELODY_PATTERNS[currentMaqam] ?? MELODY_PATTERNS["راست"]!;
    const rotate = Math.floor(rand() * pattern.length);
    for (let i = 0; i < pattern.length; i++) {
      const beats = pattern[(i + rotate) % pattern.length]!;
      const r = rand();
      const move = r < 0.55 ? (rand() < 0.5 ? -1 : 1) : r < 0.85 ? 0 : rand() < 0.5 ? -2 : 2;
      index = Math.max(-3, Math.min(scale.length + 2, index + move));
      const octave = index < 0 ? -12 : index >= scale.length ? 12 : 0;
      const scaleIndex = ((index % scale.length) + scale.length) % scale.length;
      let degree = scale[scaleIndex]! + octave;
      // A tonic landing gives each four-bar phrase a clear reference.
      const cadence = i === pattern.length - 1 &&
        ((bar + 1) % 4 === 0 || bar === bars - 1 || cadenceBars.has(bar) ||
          (transition && bar + 1 === transition.startBar));
      if (cadence) {
        degree = 0;
        index = 0;
      }
      notes.push({
        degree,
        beats,
        velocity: 0.65 + rand() * 0.35,
        maqam: currentMaqam,
        bar,
        scaleIndex: cadence ? 0 : scaleIndex,
      });
    }
  }
  return notes;
}

function encodeWav(samples: Float32Array, sampleRate: number) {
  const buffer = new ArrayBuffer(44 + samples.length * 2);
  const view = new DataView(buffer);
  const write = (o: number, s: string) => {
    for (let i = 0; i < s.length; i++) view.setUint8(o + i, s.charCodeAt(i));
  };
  write(0, "RIFF");
  view.setUint32(4, 36 + samples.length * 2, true);
  write(8, "WAVEfmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  write(36, "data");
  view.setUint32(40, samples.length * 2, true);
  for (let i = 0; i < samples.length; i++) {
    const s = Math.max(-1, Math.min(1, samples[i]!));
    view.setInt16(44 + i * 2, s * 0x7fff, true);
  }
  return new Blob([buffer], { type: "audio/wav" });
}

export type InstrumentalOptions = {
  maqam: string;
  bpm: number;
  instruments: string[];
  duration: number;
  seed?: number;
  rhythm?: string;
  pitch?: number; // بنصف الدرجة / semitones
  percussion?: boolean;
  tonicMidi?: number;
  degreeAdjustmentsCents?: number[];
  /** Experimental same-tonic scale change at half-time. */
  transitionMaqam?: string;
  /** Section cues from the lyrics editor; optional for legacy free generation. */
  arrangement?: NasheedProject;
  /** Def only produces rhythm and never synthesizes melodic instruments. */
  renderMode?: "melody" | "def-only";
};

export function synthesizeInstrumental(opts: InstrumentalOptions) {
  const sampleRate = 32000;
  if (!Number.isFinite(opts.bpm) || opts.bpm < 40 || opts.bpm > 240 ||
      !Number.isFinite(opts.duration) || opts.duration <= 0 || opts.duration > 300) {
    throw new RangeError("Invalid local generator settings");
  }
  const plan = opts.arrangement ? buildArrangementPlan(opts.arrangement, opts.bpm) : null;
  const duration = plan?.durationSeconds ?? opts.duration;
  const total = Math.floor(sampleRate * duration);
  if (opts.renderMode === "def-only" && opts.percussion === false) {
    throw new RangeError("Def-only mode requires percussion");
  }
  const out = new Float32Array(total);
  const seed = opts.seed ?? Math.floor(Math.random() * 100000);
  const beat = 60 / opts.bpm;
  const pitch = opts.pitch ?? 0;
  const tuning = normalizeTuning({
    ...(opts.tonicMidi !== undefined ? { tonicMidi: opts.tonicMidi } : {}),
    ...(opts.degreeAdjustmentsCents ? { degreeAdjustmentsCents: opts.degreeAdjustmentsCents } : {}),
  }, opts.maqam);
  const timbres = opts.renderMode === "def-only"
    ? []
    : (opts.instruments.length ? opts.instruments : ["oud"]).map(
        (i) => TIMBRE[i] ?? TIMBRE["oud"]!,
      );

  // ---- طبقة اللحن / melodic layer ----
  const audibleBars = Math.max(1, Math.ceil(duration / (beat * 4)));
  const bars = audibleBars;
  const transition = opts.transitionMaqam && opts.transitionMaqam !== opts.maqam &&
    isKnownMaqam(opts.transitionMaqam) && audibleBars >= 2
    ? { targetMaqam: opts.transitionMaqam, startBar: Math.max(1, Math.floor(audibleBars / 2)) }
    : null;
  const notes = generateMelody(opts.maqam, seed, bars, {
    degreeAdjustmentsCents: tuning.degreeAdjustmentsCents,
    transition,
    ...(plan ? { cadenceBars: plan.bars.filter((bar) => bar.cadence).map((bar) => bar.index) } : {}),
  });
  let currentBar = -1;
  let beatWithinBar = 0;
  notes.forEach((note, n) => {
    if (note.bar !== currentBar) {
      currentBar = note.bar;
      beatWithinBar = 0;
    }
    const beatStart = beatWithinBar;
    beatWithinBar += note.beats;
    const atSeconds = (note.bar * 4 + beatStart) * beat;
    if (atSeconds >= duration || timbres.length === 0) return;
    const section = plan?.bars[note.bar];
    if (section && !canSoundAtBeat(section, beatStart)) return;
    const sectionGain = section?.melodyGain ?? 0.8;
    // Shorter, softly released notes leave room for breathing between lines.
    const allowedBeats = section ? Math.max(0, 4 - section.breathBeats - beatStart) : note.beats;
    const audibleSeconds = Math.min(note.beats * beat * 0.88, allowedBeats * beat);
    if (audibleSeconds <= 0.012) return;

    const start = Math.floor(atSeconds * sampleRate);
    const freq = midiToFrequency(tuning.tonicMidi + note.degree + pitch);
    const timbre = timbres[n % timbres.length]!;
    const len = Math.min(Math.floor(audibleSeconds * sampleRate), total - start);
    const attack = 0.008;
    const release = Math.min(0.04, audibleSeconds * 0.25);
    for (let i = 0; i < len; i++) {
      const time = i / sampleRate;
      const releaseEnvelope = Math.min(1, (audibleSeconds - time) / release);
      const envelope = Math.exp(-time * timbre.decay) *
        Math.min(1, time / attack) * Math.max(0, releaseEnvelope);
      let tone = 0;
      for (let p = 0; p < timbre.partials.length; p++) {
        const amp = timbre.partials[p]!;
        tone += amp * Math.sin(2 * Math.PI * freq * (p + 1) * time);
      }
      out[start + i]! += (tone / timbre.partials.length) *
        envelope * 0.22 * note.velocity * sectionGain;
    }
  });

  // ---- طبقة الإيقاع (الدف) / percussion layer ----
  if (opts.percussion !== false) {
    const rhythm = getRhythm(opts.rhythm ?? "inshad");
    const eighth = beat / 2;
    const cache = new Map<PercType, Float32Array>();
    const barDur = eighth * rhythm.steps;
    if (plan && ![4, 8].includes(rhythm.steps)) {
      throw new RangeError("توزيع القصيدة 4/4: اختر إيقاع 4/4 أو 2/4، أو عطّل توزيع المقاطع");
    }
    for (let bar = 0; bar * barDur < duration; bar++) {
      for (const hit of rhythm.hits) {
        const atSeconds = bar * barDur + hit.pos * eighth;
        if (atSeconds >= duration) continue;
        const section = plan ? arrangementBarAtTime(plan, atSeconds) : null;
        const drumGain = section?.percussionGain ?? 0.75;
        if (drumGain <= 0) continue;
        const at = Math.floor(atSeconds * sampleRate);
        let sample = cache.get(hit.type);
        if (!sample) {
          sample = renderPercussion(hit.type, sampleRate);
          cache.set(hit.type, sample);
        }
        for (let i = 0; i < sample.length && at + i < total; i++) {
          const t = atSeconds + i / sampleRate;
          if (plan && arrangementBarAtTime(plan, t)?.type === "pause") break;
          out[at + i]! += sample[i]! * hit.vel * 0.36 * drumGain;
        }
      }
    }
  }

  // A gentle fade prevents a sharp click when the exact arrangement ends.
  const tail = Math.min(Math.round(sampleRate * 0.018), total);
  for (let i = 0; i < tail; i++) {
    const index = total - tail + i;
    out[index]! *= (tail - 1 - i) / Math.max(1, tail - 1);
  }

  // تسوية بسيطة لتفادي التشبع / soft normalisation
  let peak = 0;
  for (let i = 0; i < total; i++) peak = Math.max(peak, Math.abs(out[i]!));
  if (peak > 0.98) {
    const g = 0.98 / peak;
    for (let i = 0; i < total; i++) out[i]! *= g;
  }

  return URL.createObjectURL(encodeWav(out, sampleRate));
}
