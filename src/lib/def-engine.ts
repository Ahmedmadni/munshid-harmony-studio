/**
 * محرك الدف والإيقاعات / Def (frame drum) & percussion engine.
 *
 * كل الأصوات مُولَّدة رياضياً بدون ملفات خارجية، وتُستخدم نفس الدوال
 * في التوليد دون اتصال (offline render) وفي العزف الحي.
 * All sounds are synthesized — the same generators feed the offline
 * instrumental render and the live playback engine.
 */

export type PercType = "دف" | "دف_ثقيل" | "مرواس" | "طبل" | "رق" | "صاجات";

export const PERC_TYPES: { id: PercType; label: string; emoji: string }[] = [
  { id: "دف", label: "دف", emoji: "🪘" },
  { id: "دف_ثقيل", label: "دف ثقيل", emoji: "🥁" },
  { id: "مرواس", label: "مرواس", emoji: "🎵" },
  { id: "طبل", label: "طبل", emoji: "🛢️" },
  { id: "رق", label: "رق", emoji: "🔔" },
  { id: "صاجات", label: "صاجات", emoji: "✨" },
];

/** نمط إيقاعي: مواضع بوحدة الثُمن / rhythm pattern: positions in eighth notes */
export type Rhythm = {
  id: string;
  label: string;
  steps: number; // عدد الأثمان في الدورة
  hits: { pos: number; type: PercType; vel: number }[];
};

export const RHYTHMS: Rhythm[] = [
  {
    id: "maqsum",
    label: "مصمودي (4/4)",
    steps: 8,
    hits: [
      { pos: 0, type: "دف_ثقيل", vel: 1 },
      { pos: 2, type: "دف", vel: 0.6 },
      { pos: 3, type: "دف", vel: 0.5 },
      { pos: 4, type: "دف_ثقيل", vel: 0.85 },
      { pos: 6, type: "دف", vel: 0.6 },
      { pos: 7, type: "مرواس", vel: 0.4 },
    ],
  },
  {
    id: "mathna",
    label: "مثنى (2/4)",
    steps: 4,
    hits: [
      { pos: 0, type: "دف_ثقيل", vel: 1 },
      { pos: 2, type: "دف", vel: 0.65 },
      { pos: 3, type: "مرواس", vel: 0.4 },
    ],
  },
  {
    id: "samai",
    label: "سماعي ثقيل (10/8)",
    steps: 10,
    hits: [
      { pos: 0, type: "دف_ثقيل", vel: 1 },
      { pos: 3, type: "دف", vel: 0.6 },
      { pos: 4, type: "دف_ثقيل", vel: 0.8 },
      { pos: 6, type: "دف", vel: 0.55 },
      { pos: 8, type: "مرواس", vel: 0.45 },
    ],
  },
  {
    id: "darbuka",
    label: "دربكة (4/4 سريع)",
    steps: 8,
    hits: [
      { pos: 0, type: "طبل", vel: 1 },
      { pos: 1, type: "دف", vel: 0.4 },
      { pos: 2, type: "دف", vel: 0.6 },
      { pos: 3, type: "مرواس", vel: 0.45 },
      { pos: 4, type: "طبل", vel: 0.9 },
      { pos: 5, type: "دف", vel: 0.4 },
      { pos: 6, type: "دف", vel: 0.6 },
      { pos: 7, type: "مرواس", vel: 0.5 },
    ],
  },
  {
    id: "inshad",
    label: "إنشادي هادئ (4/4)",
    steps: 8,
    hits: [
      { pos: 0, type: "دف_ثقيل", vel: 0.9 },
      { pos: 4, type: "دف", vel: 0.6 },
      { pos: 6, type: "دف", vel: 0.35 },
    ],
  },
];

export function getRhythm(id: string): Rhythm {
  return RHYTHMS.find((r) => r.id === id) ?? RHYTHMS[0]!;
}

/** توليد عينات الضربة / render one percussion hit into samples */
export function renderPercussion(type: PercType, sampleRate: number): Float32Array {
  const spec: Record<PercType, { dur: number; tone: number; ring: number; decay: number; noise: number }> = {
    دف: { dur: 0.24, tone: 210, ring: 430, decay: 22, noise: 0.35 },
    دف_ثقيل: { dur: 0.45, tone: 96, ring: 165, decay: 9, noise: 0.18 },
    مرواس: { dur: 0.14, tone: 520, ring: 1250, decay: 38, noise: 0.55 },
    طبل: { dur: 0.55, tone: 68, ring: 120, decay: 7, noise: 0.12 },
    رق: { dur: 0.18, tone: 760, ring: 1900, decay: 34, noise: 0.75 },
    صاجات: { dur: 0.3, tone: 2100, ring: 3600, decay: 16, noise: 0.9 },
  };
  const s = spec[type];
  const len = Math.floor(sampleRate * s.dur);
  const data = new Float32Array(len);
  for (let i = 0; i < len; i++) {
    const t = i / sampleRate;
    const body =
      Math.exp(-t * s.decay) * Math.sin(2 * Math.PI * s.tone * t) +
      Math.exp(-t * s.decay * 1.5) * Math.sin(2 * Math.PI * s.ring * t) * 0.5;
    const snap = (Math.random() * 2 - 1) * Math.exp(-t * 90) * s.noise;
    data[i] = (body + snap) * 0.7;
  }
  return data;
}

export class DefEngine {
  private ctx: AudioContext;
  private bus: GainNode;
  private buffers = new Map<PercType, AudioBuffer>();
  private timer: ReturnType<typeof setInterval> | null = null;

  constructor(ctx: AudioContext, destination?: AudioNode) {
    this.ctx = ctx;
    this.bus = ctx.createGain();
    this.bus.gain.value = 0.9;
    this.bus.connect(destination ?? ctx.destination);
    for (const { id } of PERC_TYPES) {
      const samples = renderPercussion(id, ctx.sampleRate);
      const buffer = ctx.createBuffer(1, samples.length, ctx.sampleRate);
      buffer.getChannelData(0).set(samples);
      this.buffers.set(id, buffer);
    }
  }

  playDef(type: PercType, volume = 0.8, delay = 0) {
    const buffer = this.buffers.get(type) ?? this.buffers.get("دف")!;
    const source = this.ctx.createBufferSource();
    source.buffer = buffer;
    const gain = this.ctx.createGain();
    gain.gain.value = volume;
    source.connect(gain).connect(this.bus);
    source.start(this.ctx.currentTime + delay);
    return source;
  }

  /** تشغيل دورة إيقاعية متكررة / start a looping rhythm */
  startRhythm(rhythmId: string, bpm: number, volume = 0.8) {
    this.stopRhythm();
    const rhythm = getRhythm(rhythmId);
    const eighth = 30 / bpm; // مدة الثُمن بالثواني
    const bar = eighth * rhythm.steps;
    let nextBar = this.ctx.currentTime + 0.08;

    const schedule = () => {
      while (nextBar < this.ctx.currentTime + 0.6) {
        for (const hit of rhythm.hits) {
          const at = nextBar + hit.pos * eighth - this.ctx.currentTime;
          if (at >= 0) this.playDef(hit.type, hit.vel * volume, at);
        }
        nextBar += bar;
      }
    };
    schedule();
    this.timer = setInterval(schedule, 200);
  }

  stopRhythm() {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }

  setVolume(v: number) {
    this.bus.gain.setTargetAtTime(v, this.ctx.currentTime, 0.02);
  }

  dispose() {
    this.stopRhythm();
    this.bus.disconnect();
  }
}
