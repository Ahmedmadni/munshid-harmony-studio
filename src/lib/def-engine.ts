/**
 * محرك الدف والإيقاعات / Def (frame drum) & percussion engine.
 *
 * نمذجة غشاء الدف بأنماط رنين غير متناسقة + صدمة عالية التردد،
 * مع سلسلة معادلة ترددية وصدى غرفة خفيف، ودعم اختياري لعينات
 * صوتية حقيقية من `/samples/*.wav` مع رجوع تلقائي للتركيب.
 * Physically-inspired membrane modelling with a proper attack transient,
 * an EQ chain, light room reverb, and optional real samples with fallback.
 */

export type PercType =
  | "دف"
  | "دف_ثقيل"
  | "حافة"
  | "مرواس"
  | "طبل"
  | "رق"
  | "صاجات";

export const PERC_TYPES: { id: PercType; label: string; emoji: string }[] = [
  { id: "دف", label: "دف", emoji: "🪘" },
  { id: "دف_ثقيل", label: "دف ثقيل", emoji: "🥁" },
  { id: "حافة", label: "حافة الدف", emoji: "🌀" },
  { id: "مرواس", label: "مرواس", emoji: "🎵" },
  { id: "طبل", label: "طبل", emoji: "🛢️" },
  { id: "رق", label: "رق", emoji: "🔔" },
  { id: "صاجات", label: "صاجات", emoji: "✨" },
];

/** أسماء ملفات العينات الاختيارية / optional sample file names */
const SAMPLE_FILES: Record<PercType, string> = {
  دف: "def_light",
  دف_ثقيل: "def_heavy",
  حافة: "def_rim",
  مرواس: "mrawas",
  طبل: "tabal",
  رق: "riq",
  صاجات: "cymbals",
};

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
      { pos: 3, type: "حافة", vel: 0.45 },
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
      { pos: 6, type: "حافة", vel: 0.5 },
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
      { pos: 5, type: "حافة", vel: 0.4 },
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
  {
    id: "hadra_fast",
    label: "حضرة سريعة",
    steps: 8,
    hits: [
      { pos: 0, type: "دف_ثقيل", vel: 1 },
      { pos: 1, type: "دف", vel: 0.5 },
      { pos: 2, type: "حافة", vel: 0.6 },
      { pos: 3, type: "دف", vel: 0.55 },
      { pos: 4, type: "دف_ثقيل", vel: 0.95 },
      { pos: 5, type: "دف", vel: 0.5 },
      { pos: 6, type: "حافة", vel: 0.6 },
      { pos: 7, type: "رق", vel: 0.45 },
    ],
  },
  {
    id: "hadra_slow",
    label: "حضرة بطيئة",
    steps: 12,
    hits: [
      { pos: 0, type: "دف_ثقيل", vel: 1 },
      { pos: 3, type: "مرواس", vel: 0.55 },
      { pos: 5, type: "دف", vel: 0.6 },
      { pos: 6, type: "دف_ثقيل", vel: 0.85 },
      { pos: 8, type: "رق", vel: 0.45 },
      { pos: 10, type: "طبل", vel: 0.6 },
      { pos: 11, type: "حافة", vel: 0.4 },
    ],
  },
];

export function getRhythm(id: string): Rhythm {
  return RHYTHMS.find((r) => r.id === id) ?? RHYTHMS[0]!;
}

/** مواصفات نمذجة كل آلة / per-instrument modelling spec */
type Spec = {
  dur: number;
  f0: number; // التردد الأساسي للغشاء
  modes: number[]; // نسب الأنماط غير المتناسقة
  decay: number; // انحلال الجسم
  attack: number; // حدّة الصدمة (كلما زاد كان أسرع)
  snap: number; // مقدار ضجيج الصدمة
  snapHz: number; // لون الصدمة
  jingle: number; // صاجات/جلاجل
  bright: number; // رنين الجلد العالي
};

const SPECS: Record<PercType, Spec> = {
  // دف خفيف: صدمة واضحة ورنين جلد عالٍ
  دف: { dur: 0.55, f0: 205, modes: [1, 1.59, 2.14, 2.92, 3.5], decay: 13, attack: 900, snap: 0.5, snapHz: 3200, jingle: 0, bright: 0.55 },
  // دف ثقيل: صدر عميق مع ضربة صدر قوية
  دف_ثقيل: { dur: 0.95, f0: 92, modes: [1, 1.52, 2.05, 2.7], decay: 6, attack: 620, snap: 0.32, snapHz: 1500, jingle: 0, bright: 0.28 },
  // حافة الدف: قصيرة وحادة
  حافة: { dur: 0.28, f0: 480, modes: [1, 1.62, 2.3, 3.1], decay: 30, attack: 1600, snap: 0.75, snapHz: 5200, jingle: 0.1, bright: 0.8 },
  مرواس: { dur: 0.24, f0: 340, modes: [1, 1.58, 2.2, 3.0], decay: 26, attack: 1300, snap: 0.6, snapHz: 4200, jingle: 0, bright: 0.65 },
  طبل: { dur: 1.15, f0: 62, modes: [1, 1.48, 1.98, 2.6], decay: 4.6, attack: 420, snap: 0.22, snapHz: 900, jingle: 0, bright: 0.16 },
  رق: { dur: 0.5, f0: 300, modes: [1, 1.6, 2.25, 3.05], decay: 22, attack: 1500, snap: 0.6, snapHz: 4600, jingle: 0.7, bright: 0.7 },
  صاجات: { dur: 0.7, f0: 720, modes: [1, 1.71, 2.44, 3.31, 4.6], decay: 9, attack: 2000, snap: 0.5, snapHz: 7000, jingle: 1, bright: 0.9 },
};

/** ضجيج مُلوَّن بمرشح بسيط لتقليد رنين الجلد / one-pole filtered noise */
function shapedNoise(len: number, sampleRate: number, hz: number, seedState: { v: number }) {
  const out = new Float32Array(len);
  const a = Math.exp((-2 * Math.PI * hz) / sampleRate);
  let lp = 0;
  for (let i = 0; i < len; i++) {
    // مولّد شبه عشوائي ثابت لتكرار النتيجة
    seedState.v = (seedState.v * 1664525 + 1013904223) >>> 0;
    const n = (seedState.v / 0xffffffff) * 2 - 1;
    lp = n * (1 - a) + lp * a;
    out[i] = n - lp; // تمرير عالٍ
  }
  return out;
}

/** توليد عينات الضربة / render one percussion hit into samples */
export function renderPercussion(type: PercType, sampleRate: number): Float32Array {
  const s = SPECS[type] ?? SPECS["دف"];
  const len = Math.floor(sampleRate * s.dur);
  const data = new Float32Array(len);
  const seed = { v: 0x9e3779b9 ^ type.length * 2654435761 };
  const noise = shapedNoise(len, sampleRate, s.snapHz, seed);

  // أطوار عشوائية ثابتة لكل نمط
  const phases = s.modes.map((_, i) => (i * 1.7) % (2 * Math.PI));

  for (let i = 0; i < len; i++) {
    const t = i / sampleRate;
    const attackEnv = 1 - Math.exp(-t * s.attack);

    // أنماط الغشاء غير المتناسقة، كل نمط أعلى ينحلّ أسرع
    let body = 0;
    for (let m = 0; m < s.modes.length; m++) {
      const ratio = s.modes[m]!;
      const amp = 1 / (1 + m * 1.35);
      const dec = s.decay * (1 + m * 0.85);
      // انزلاق نغمي بسيط في البداية (شدّ الجلد) لإعطاء إحساس الصدمة
      const glide = 1 + 0.22 * Math.exp(-t * 60);
      body +=
        amp *
        Math.exp(-t * dec) *
        Math.sin(2 * Math.PI * s.f0 * ratio * glide * t + phases[m]!);
    }
    body /= s.modes.length * 0.55;

    // صدمة العصا/اليد على الجلد
    const snap = noise[i]! * Math.exp(-t * 140) * s.snap;
    // رنين الجلد العالي بعد الضربة
    const skin = noise[i]! * Math.exp(-t * 26) * s.bright * 0.35;
    // الجلاجل والصاجات
    const jing =
      s.jingle > 0
        ? noise[i]! * Math.exp(-t * 7) * s.jingle * 0.3 * (0.6 + 0.4 * Math.sin(2 * Math.PI * 5200 * t))
        : 0;

    let v = (body + snap + skin + jing) * attackEnv;
    // إشباع طري لزيادة الحضور دون تشويه قاسٍ
    v = Math.tanh(v * 1.6) * 0.82;
    data[i] = v;
  }

  // تلاشٍ نهائي لمنع الطقطقة
  const fade = Math.min(400, Math.floor(len * 0.1));
  for (let i = 0; i < fade; i++) data[len - 1 - i]! *= i / fade;

  // تطبيع الذروة
  let peak = 0;
  for (let i = 0; i < len; i++) peak = Math.max(peak, Math.abs(data[i]!));
  if (peak > 0) {
    const g = 0.95 / peak;
    for (let i = 0; i < len; i++) data[i]! *= g;
  }
  return data;
}

export type DefQuality = "high" | "medium" | "low";

export class DefEngine {
  private ctx: BaseAudioContext;
  private input: BiquadFilterNode; // مدخل السلسلة
  private bus: GainNode; // المخرج النهائي
  private wet: GainNode | null = null;
  private buffers = new Map<PercType, AudioBuffer>();
  private timer: ReturnType<typeof setInterval> | null = null;
  private quality: DefQuality = "high";

  constructor(ctx: BaseAudioContext, destination?: AudioNode) {
    this.ctx = ctx;

    // ---- سلسلة المعادلة الترددية / EQ chain ----
    const highPass = ctx.createBiquadFilter();
    highPass.type = "highpass";
    highPass.frequency.value = 55;
    highPass.Q.value = 0.7;

    const bodyBoost = ctx.createBiquadFilter();
    bodyBoost.type = "peaking";
    bodyBoost.frequency.value = 120;
    bodyBoost.gain.value = 3;
    bodyBoost.Q.value = 1;

    const midBoost = ctx.createBiquadFilter();
    midBoost.type = "peaking";
    midBoost.frequency.value = 1800;
    midBoost.gain.value = 4;
    midBoost.Q.value = 1.4;

    const air = ctx.createBiquadFilter();
    air.type = "highshelf";
    air.frequency.value = 6500;
    air.gain.value = 2.5;

    const lowPass = ctx.createBiquadFilter();
    lowPass.type = "lowpass";
    lowPass.frequency.value = 13000;

    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -14;
    comp.knee.value = 8;
    comp.ratio.value = 3;
    comp.attack.value = 0.002;
    comp.release.value = 0.12;

    this.bus = ctx.createGain();
    this.bus.gain.value = 0.95;

    highPass.connect(bodyBoost).connect(midBoost).connect(air).connect(lowPass).connect(comp).connect(this.bus);
    this.input = highPass;

    // ---- صدى غرفة خفيف / light room reverb send ----
    try {
      const convolver = ctx.createConvolver();
      convolver.buffer = this.createRoomImpulse(0.32);
      const send = ctx.createGain();
      send.gain.value = 0.16;
      const wet = ctx.createGain();
      wet.gain.value = 0.55;
      comp.connect(send).connect(convolver).connect(wet).connect(this.bus);
      this.wet = send;
    } catch {
      this.wet = null;
    }

    this.bus.connect(destination ?? ctx.destination);

    for (const { id } of PERC_TYPES) {
      const samples = renderPercussion(id, ctx.sampleRate);
      const buffer = ctx.createBuffer(1, samples.length, ctx.sampleRate);
      buffer.getChannelData(0).set(samples);
      this.buffers.set(id, buffer);
    }
  }

  /** استجابة نبضية لغرفة صغيرة / small-room impulse response */
  private createRoomImpulse(duration: number) {
    const sr = this.ctx.sampleRate;
    const len = Math.floor(sr * duration);
    const buffer = this.ctx.createBuffer(2, len, sr);
    for (let ch = 0; ch < 2; ch++) {
      const data = buffer.getChannelData(ch);
      for (let i = 0; i < len; i++) {
        const t = i / sr;
        data[i] = (Math.random() * 2 - 1) * Math.exp(-t * 9);
      }
    }
    return buffer;
  }

  /**
   * تحميل عينات صوتية حقيقية إن وُجدت في /samples، وإلا تبقى العينات المركّبة.
   * Load real samples when present; synthesized buffers stay as fallback.
   */
  async preloadSamples(onProgress?: (progress: number) => void) {
    const entries = Object.entries(SAMPLE_FILES) as [PercType, string][];
    let done = 0;
    let loaded = 0;
    for (const [id, file] of entries) {
      try {
        const res = await fetch(`/samples/${file}.wav`);
        if (res.ok) {
          const type = res.headers.get("content-type") ?? "";
          if (!type.includes("html")) {
            const buf = await res.arrayBuffer();
            const decoded = await (this.ctx as AudioContext).decodeAudioData(buf);
            this.buffers.set(id, decoded);
            loaded++;
          }
        }
      } catch {
        /* تجاهل: يبقى الصوت المركّب */
      }
      done++;
      onProgress?.(done / entries.length);
    }
    return loaded;
  }

  setQuality(quality: DefQuality) {
    this.quality = quality;
    if (this.wet) this.wet.gain.value = quality === "high" ? 0.16 : quality === "medium" ? 0.08 : 0;
  }

  playDef(type: PercType, volume = 0.8, delay = 0) {
    const buffer = this.buffers.get(type) ?? this.buffers.get("دف")!;
    const source = this.ctx.createBufferSource();
    source.buffer = buffer;
    // تنويع طفيف في الطبقة لتفادي تكرار الضربة الآلي
    source.playbackRate.value = 1 + (Math.random() * 2 - 1) * (this.quality === "low" ? 0 : 0.03);
    const gain = this.ctx.createGain();
    gain.gain.value = Math.min(volume, 1);
    source.connect(gain).connect(this.input);
    source.start(this.ctx.currentTime + delay);
    return source;
  }

  /** رول دف متصاعد / accelerating def roll */
  playRoll(bpm: number, duration = 1, type: PercType = "دف") {
    const sixteenth = 15 / bpm;
    const count = Math.max(2, Math.round(duration / sixteenth));
    for (let i = 0; i < count; i++) {
      const vol = 0.35 + 0.5 * (i / Math.max(1, count - 1));
      this.playDef(type, vol, i * sixteenth);
    }
  }

  /** فلام: ضربتان متلاصقتان / flam pair */
  playFlam(type: PercType = "دف_ثقيل", volume = 0.9, delay = 0) {
    this.playDef(type === "دف_ثقيل" ? "دف" : type, volume * 0.5, delay);
    this.playDef(type, volume, delay + 0.028);
  }

  /** شدة العشوائية المحسوبة 0..1 / humanization intensity */
  humanize = 0.6;

  /** انحرافات آخر دورة مُجدولة للعرض البصري / last scheduled cycle deviations */
  private lastCycle: { pos: number; timingMs: number; velFactor: number }[] = [];

  setHumanize(v: number) {
    this.humanize = Math.max(0, Math.min(1, v));
  }

  /** نسخة من انحرافات آخر دورة / snapshot of last cycle deviations */
  getLastCycle() {
    return this.lastCycle.map((d) => ({ ...d }));
  }

  /** تشغيل دورة إيقاعية متكررة / start a looping rhythm */
  startRhythm(rhythmId: string, bpm: number, volume = 0.8) {
    this.stopRhythm();
    const rhythm = getRhythm(rhythmId);
    const eighth = 30 / bpm; // مدة الثُمن بالثواني
    const bar = eighth * rhythm.steps;
    let nextBar = this.ctx.currentTime + 0.08;
    let barIndex = 0;

    const schedule = () => {
      while (nextBar < this.ctx.currentTime + 0.6) {
        const h = this.humanize;
        const cycleDevs: { pos: number; timingMs: number; velFactor: number }[] = [];
        for (const hit of rhythm.hits) {
          // ---- Humanization: عشوائية محسوبة دون تغيير النمط ----
          // التوقيت: انحراف غاوسي صغير؛ الضربات الثقيلة (pos 0) أثبت من الخفيفة
          const isDownbeat = hit.pos === 0;
          const sigmaMs = (isDownbeat ? 3 : 9) * h;
          const timingJitter = (this.gaussian() * sigmaMs) / 1000;
          // القوة: تباين عشوائي ±8% (مضبوط بالشدة) مع «تنفّس» بطيء بين الدورات
          const cycleBreath = 1 - 0.04 * h + 0.04 * h * Math.sin((barIndex / 4) * Math.PI * 2 + hit.pos);
          const velJitter = 1 - 0.08 * h + Math.random() * 0.16 * h;
          const velFactor = velJitter * cycleBreath;
          const vel = hit.vel * volume * velFactor;

          const at = nextBar + hit.pos * eighth + timingJitter - this.ctx.currentTime;
          cycleDevs.push({ pos: hit.pos, timingMs: timingJitter * 1000, velFactor });
          if (at < 0) continue;
          // فلام على الضربة الأولى كل أربع دورات لإحساس الحضرة الحي
          if (isDownbeat && barIndex % 4 === 3) this.playFlam(hit.type, vel, at);
          else this.playDef(hit.type, vel, at);
        }
        this.lastCycle = cycleDevs;
        nextBar += bar;
        barIndex++;
      }
    };
    schedule();
    this.timer = setInterval(schedule, 200);
  }

  /** مولّد غاوسي (Box–Muller) لانحراف توقيت طبيعي / gaussian jitter in ~[-1,1] */
  private gaussian(): number {
    const u = Math.max(Math.random(), 1e-9);
    const v = Math.random();
    const g = Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
    return Math.max(-1.5, Math.min(1.5, g * 0.5)); // قصّ الأذيال البعيدة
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
