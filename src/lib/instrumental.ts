/**
 * توليد مقطوعة تجريبية محلياً (حتى ربط Claude الحقيقي).
 * Local placeholder instrumental synthesis until the real Claude API is wired.
 */

const MAQAM_SCALES: Record<string, number[]> = {
  // نسب نصف الدرجة تقريبياً / approximate semitone steps
  بياتي: [0, 1.5, 3, 5, 7, 8, 10],
  حجاز: [0, 1, 4, 5, 7, 8, 11],
  راست: [0, 2, 3.5, 5, 7, 9, 10.5],
  نهاوند: [0, 2, 3, 5, 7, 8, 10],
  صبا: [0, 1.5, 3, 4, 7, 8, 10],
};

const TIMBRE: Record<string, { partials: number[]; decay: number }> = {
  oud: { partials: [1, 0.5, 0.28, 0.12], decay: 5 },
  qanun: { partials: [1, 0.35, 0.4, 0.2], decay: 7 },
  piano: { partials: [1, 0.3, 0.15, 0.07], decay: 4 },
  electronic: { partials: [1, 0.6, 0.2, 0.45], decay: 2.2 },
};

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

export function synthesizeInstrumental(opts: {
  maqam: string;
  bpm: number;
  instruments: string[];
  duration: number;
}) {
  const sampleRate = 22050;
  const total = Math.floor(sampleRate * opts.duration);
  const out = new Float32Array(total);
  const scale = MAQAM_SCALES[opts.maqam] ?? MAQAM_SCALES["نهاوند"]!;
  const beat = 60 / opts.bpm;
  const stepDur = beat / 2;
  const steps = Math.floor(opts.duration / stepDur);
  const timbres = (opts.instruments.length ? opts.instruments : ["oud"]).map(
    (i) => TIMBRE[i] ?? TIMBRE["oud"]!,
  );

  for (let s = 0; s < steps; s++) {
    const degree = scale[(s * 3 + Math.floor(s / 4)) % scale.length]!;
    const octave = s % 8 === 0 ? -12 : 0;
    const freq = 220 * Math.pow(2, (degree + octave) / 12);
    const start = Math.floor(s * stepDur * sampleRate);
    const len = Math.floor(stepDur * sampleRate * 1.8);
    const t = timbres[s % timbres.length]!;
    for (let i = 0; i < len && start + i < total; i++) {
      const time = i / sampleRate;
      const env = Math.exp(-time * t.decay) * Math.min(1, time * 200);
      let v = 0;
      t.partials.forEach((amp, p) => {
        v += amp * Math.sin(2 * Math.PI * freq * (p + 1) * time);
      });
      out[start + i]! += (v / t.partials.length) * env * 0.22;
    }
    // نبضة إيقاعية خفيفة / soft percussive pulse
    if (s % 2 === 0) {
      const plen = Math.floor(0.09 * sampleRate);
      for (let i = 0; i < plen && start + i < total; i++) {
        const time = i / sampleRate;
        out[start + i]! += (Math.random() * 2 - 1) * Math.exp(-time * 45) * 0.12;
      }
    }
  }

  return URL.createObjectURL(encodeWav(out, sampleRate));
}
