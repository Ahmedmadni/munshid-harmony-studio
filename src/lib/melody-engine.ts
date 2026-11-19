/**
 * محرك النغم الحي / Live melodic engine.
 * يعزف النغمات فوراً عند الضغط، ويشغّل اللحن المبني يدوياً.
 */

export type MelodicId = "oud" | "qanun" | "nay" | "violin" | "santur" | "piano";

export const MELODIC_INSTRUMENTS: { id: MelodicId; label: string; emoji: string }[] = [
  { id: "oud", label: "عود", emoji: "🎸" },
  { id: "qanun", label: "قانون", emoji: "🎹" },
  { id: "nay", label: "ناي", emoji: "🎷" },
  { id: "violin", label: "كمان", emoji: "🎻" },
  { id: "santur", label: "سنطور", emoji: "🎵" },
  { id: "piano", label: "بيانو", emoji: "🎼" },
];

/** نغمات السلّم مع أرباع الأنغام العربية / notes incl. Arabic quarter tones */
export type Note = { name: string; freq: number; quarter?: boolean; midi: number };

export const NOTES: Note[] = [
  { name: "دو", freq: 261.63, midi: 60 },
  { name: "دو#", freq: 277.18, midi: 61 },
  { name: "ري", freq: 293.66, midi: 62 },
  { name: "ري نصف بيمول", freq: 285.3, quarter: true, midi: 62 },
  { name: "ري#", freq: 311.13, midi: 63 },
  { name: "مي", freq: 329.63, midi: 64 },
  { name: "مي نصف بيمول", freq: 320.24, quarter: true, midi: 64 },
  { name: "فا", freq: 349.23, midi: 65 },
  { name: "فا#", freq: 369.99, midi: 66 },
  { name: "صول", freq: 392.0, midi: 67 },
  { name: "صول#", freq: 415.3, midi: 68 },
  { name: "لا", freq: 440.0, midi: 69 },
  { name: "سي نصف بيمول", freq: 479.82, quarter: true, midi: 71 },
  { name: "سي", freq: 493.88, midi: 71 },
];

const TIMBRE: Record<MelodicId, { type: OscillatorType; harm: number; decay: number }> = {
  oud: { type: "triangle", harm: 0.35, decay: 3.4 },
  qanun: { type: "square", harm: 0.25, decay: 4.2 },
  nay: { type: "sine", harm: 0.12, decay: 1.6 },
  violin: { type: "sawtooth", harm: 0.2, decay: 1.2 },
  santur: { type: "triangle", harm: 0.45, decay: 5.5 },
  piano: { type: "sine", harm: 0.5, decay: 3.8 },
};

export class MelodyEngine {
  private ctx: BaseAudioContext;
  private bus: GainNode;

  constructor(ctx: BaseAudioContext, destination?: AudioNode) {
    this.ctx = ctx;
    this.bus = ctx.createGain();
    this.bus.gain.value = 0.55;
    this.bus.connect(destination ?? ctx.destination);
  }

  get context() {
    return this.ctx;
  }

  /** عزف نغمة واحدة / play a single note */
  playNote(frequency: number, instrument: MelodicId = "oud", duration = 0.6, delay = 0) {
    const t = this.ctx.currentTime + delay;
    if (instrument === "piano") {
      this.playPiano(frequency, Math.max(duration, 0.35), t);
      return;
    }
    const spec = TIMBRE[instrument] ?? TIMBRE.oud;

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0, t);
    gain.gain.linearRampToValueAtTime(0.7, t + 0.03);
    gain.gain.exponentialRampToValueAtTime(0.0008, t + duration);
    gain.connect(this.bus);


    const osc = this.ctx.createOscillator();
    osc.type = spec.type;
    osc.frequency.setValueAtTime(frequency, t);
    osc.connect(gain);
    osc.start(t);
    osc.stop(t + duration + 0.05);

    // توافقي علوي لإثراء الجرس / upper harmonic for a richer timbre
    const harm = this.ctx.createOscillator();
    harm.type = "sine";
    harm.frequency.setValueAtTime(frequency * 2, t);
    const hg = this.ctx.createGain();
    hg.gain.setValueAtTime(0, t);
    hg.gain.linearRampToValueAtTime(spec.harm * 0.5, t + 0.02);
    hg.gain.exponentialRampToValueAtTime(0.0005, t + duration * 0.8);
    harm.connect(hg).connect(this.bus);
    harm.start(t);
    harm.stop(t + duration + 0.05);
  }
  /**
   * صوت بيانو واقعي: مطارق + توافقيات غير متناسقة + رنين الأوتار.
   * Realistic piano: hammer noise, inharmonic partials, string resonance.
   */
  private playPiano(freq: number, duration: number, t: number) {
    const release = Math.min(duration * 1.9 + 0.6, 6);

    // جسم النغمة / body filter
    const body = this.ctx.createBiquadFilter();
    body.type = "lowpass";
    body.frequency.setValueAtTime(Math.min(9000, freq * 12), t);
    body.frequency.exponentialRampToValueAtTime(Math.max(600, freq * 3), t + release);
    body.Q.value = 0.6;
    body.connect(this.bus);

    const partials = [1, 2, 3, 4, 5, 6];
    const amps = [1, 0.5, 0.26, 0.14, 0.07, 0.035];
    const B = 0.0004; // معامل عدم التناسق / inharmonicity

    partials.forEach((n, i) => {
      const f = freq * n * Math.sqrt(1 + B * n * n);
      if (f > 16000) return;
      const decay = release / (1 + i * 0.55);
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(0.42 * amps[i]!, t + 0.004);
      g.gain.exponentialRampToValueAtTime(0.0001, t + decay);
      g.connect(body);

      const osc = this.ctx.createOscillator();
      osc.type = "sine";
      osc.frequency.setValueAtTime(f, t);
      // انزلاق بسيط للنبرة عند الضرب / slight pitch drop after the strike
      osc.frequency.exponentialRampToValueAtTime(f * 0.999, t + 0.25);
      osc.detune.value = (i % 2 === 0 ? 1 : -1) * (1.5 + i);
      osc.connect(g);
      osc.start(t);
      osc.stop(t + decay + 0.05);
    });

    // ضربة المطرقة / hammer transient
    const noiseLen = Math.floor(this.ctx.sampleRate * 0.05);
    const buf = this.ctx.createBuffer(1, noiseLen, this.ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < noiseLen; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / noiseLen, 3);
    }
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    const hp = this.ctx.createBiquadFilter();
    hp.type = "bandpass";
    hp.frequency.value = Math.min(6000, freq * 6);
    hp.Q.value = 0.8;
    const ng = this.ctx.createGain();
    ng.gain.setValueAtTime(0.12, t);
    ng.gain.exponentialRampToValueAtTime(0.0001, t + 0.08);
    src.connect(hp).connect(ng).connect(this.bus);
    src.start(t);
    src.stop(t + 0.06);
  }


  /** نغمة ربعية بالسنت / quarter-tone shift in cents */
  playQuarterNote(
    baseFrequency: number,
    quarter: "neutral" | "half_flat" | "half_sharp",
    instrument: MelodicId = "oud",
    duration = 0.6,
  ) {
    const cents = quarter === "half_flat" ? -50 : quarter === "half_sharp" ? 50 : 0;
    this.playNote(baseFrequency * Math.pow(2, cents / 1200), instrument, duration);
  }

  setVolume(v: number) {
    this.bus.gain.setTargetAtTime(v, this.ctx.currentTime, 0.02);
  }

  dispose() {
    this.bus.disconnect();
  }
}
