/**
 * توليد مقطوعة محلياً مع تنويع عشوائي وإيقاع متزن.
 * Local instrumental synthesis with seeded variation and a steady iqaa.
 */

import { getRhythm, renderPercussion, type PercType } from "./def-engine";

const MAQAM_SCALES: Record<string, number[]> = {
  // نسب نصف الدرجة تقريبياً / approximate semitone steps
  بياتي: [0, 1.5, 3, 5, 7, 8, 10],
  حجاز: [0, 1, 4, 5, 7, 8, 11],
  راست: [0, 2, 3.5, 5, 7, 9, 10.5],
  نهاوند: [0, 2, 3, 5, 7, 8, 10],
  صبا: [0, 1.5, 3, 4, 7, 8, 10],
  كرد: [0, 1, 3, 5, 7, 8, 10],
  عجم: [0, 2, 4, 5, 7, 9, 11],
};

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

export type MelodyNote = { degree: number; beats: number; velocity: number };

/** بناء لحن متنوع ضمن المقام / build a varied melody inside the maqam */
export function generateMelody(maqam: string, seed: number, bars = 8): MelodyNote[] {
  const scale = MAQAM_SCALES[maqam] ?? MAQAM_SCALES["نهاوند"]!;
  const pattern = MELODY_PATTERNS[maqam] ?? MELODY_PATTERNS["راست"]!;
  const rand = mulberry32(seed);
  const notes: MelodyNote[] = [];
  let index = Math.floor(rand() * scale.length);

  for (let bar = 0; bar < bars; bar++) {
    const rotate = Math.floor(rand() * pattern.length);
    for (let i = 0; i < pattern.length; i++) {
      const beats = pattern[(i + rotate) % pattern.length]!;
      // حركة لحنية سلسة: خطوة ±1 غالباً وقفزة أحياناً / mostly stepwise motion
      const r = rand();
      const move = r < 0.55 ? (rand() < 0.5 ? -1 : 1) : r < 0.85 ? 0 : rand() < 0.5 ? -2 : 2;
      index = Math.max(-3, Math.min(scale.length + 2, index + move));
      const octave = index < 0 ? -12 : index >= scale.length ? 12 : 0;
      const degree = scale[((index % scale.length) + scale.length) % scale.length]! + octave;
      notes.push({ degree, beats, velocity: 0.65 + rand() * 0.35 });
    }
    // ختام الدورة على درجة القرار أحياناً / occasional cadence on the tonic
    if (bar % 4 === 3) index = 0;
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
};

export function synthesizeInstrumental(opts: InstrumentalOptions) {
  const sampleRate = 22050;
  const total = Math.floor(sampleRate * opts.duration);
  const out = new Float32Array(total);
  const seed = opts.seed ?? Math.floor(Math.random() * 100000);
  const beat = 60 / opts.bpm;
  const pitch = opts.pitch ?? 0;
  const timbres = (opts.instruments.length ? opts.instruments : ["oud"]).map(
    (i) => TIMBRE[i] ?? TIMBRE["oud"]!,
  );

  // ---- طبقة اللحن / melodic layer ----
  const notes = generateMelody(opts.maqam, seed, Math.ceil(opts.duration / (beat * 4)) + 4);
  let cursor = 0;
  notes.forEach((note, n) => {
    const start = Math.floor(cursor * sampleRate);
    if (start >= total) return;
    const freq = 220 * Math.pow(2, (note.degree + pitch) / 12);
    const t = timbres[n % timbres.length]!;
    const len = Math.floor(note.beats * beat * sampleRate * 1.6);
    for (let i = 0; i < len && start + i < total; i++) {
      const time = i / sampleRate;
      const env = Math.exp(-time * t.decay) * Math.min(1, time * 200);
      let v = 0;
      t.partials.forEach((amp, p) => {
        v += amp * Math.sin(2 * Math.PI * freq * (p + 1) * time);
      });
      out[start + i]! += (v / t.partials.length) * env * 0.22 * note.velocity;
    }
    cursor += note.beats * beat;
  });

  // ---- طبقة الإيقاع (الدف) / percussion layer ----
  if (opts.percussion !== false) {
    const rhythm = getRhythm(opts.rhythm ?? "inshad");
    const eighth = beat / 2;
    const cache = new Map<PercType, Float32Array>();
    const barDur = eighth * rhythm.steps;
    for (let bar = 0; bar * barDur < opts.duration; bar++) {
      for (const hit of rhythm.hits) {
        const at = Math.floor((bar * barDur + hit.pos * eighth) * sampleRate);
        if (at >= total) continue;
        let sample = cache.get(hit.type);
        if (!sample) {
          sample = renderPercussion(hit.type, sampleRate);
          cache.set(hit.type, sample);
        }
        for (let i = 0; i < sample.length && at + i < total; i++) {
          out[at + i]! += sample[i]! * hit.vel * 0.45;
        }
      }
    }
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
