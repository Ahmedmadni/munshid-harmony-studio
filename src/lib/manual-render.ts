import { DefEngine, getRhythm } from "./def-engine";
import { MelodyEngine, NOTES, type MelodicId } from "./melody-engine";
import { applyNoteCents } from "./note-tuning";

/**
 * تحويل اللحن المبني يدوياً إلى ملف WAV / render the manual grid to a WAV blob.
 */

export type NoteFx = "normal" | "staccato" | "legato" | "arpeggio";
export type GridNote = { step: number; row: number; fx?: NoteFx; cents?: number };
export type MelodyFx = { reverb: boolean; delay: boolean; chorus: boolean };

export function encodeWav(buffer: AudioBuffer): Blob {
  const channels = buffer.numberOfChannels;
  const length = buffer.length;
  const data = new DataView(new ArrayBuffer(44 + length * channels * 2));
  const write = (offset: number, text: string) => {
    for (let i = 0; i < text.length; i++) data.setUint8(offset + i, text.charCodeAt(i));
  };
  write(0, "RIFF");
  data.setUint32(4, 36 + length * channels * 2, true);
  write(8, "WAVEfmt ");
  data.setUint32(16, 16, true);
  data.setUint16(20, 1, true);
  data.setUint16(22, channels, true);
  data.setUint32(24, buffer.sampleRate, true);
  data.setUint32(28, buffer.sampleRate * channels * 2, true);
  data.setUint16(32, channels * 2, true);
  data.setUint16(34, 16, true);
  write(36, "data");
  data.setUint32(40, length * channels * 2, true);

  let offset = 44;
  const chans = Array.from({ length: channels }, (_, c) => buffer.getChannelData(c));
  for (let i = 0; i < length; i++) {
    for (let c = 0; c < channels; c++) {
      const s = Math.max(-1, Math.min(1, chans[c]![i]!));
      data.setInt16(offset, s < 0 ? s * 0x8000 : s * 0x7fff, true);
      offset += 2;
    }
  }
  return new Blob([data.buffer], { type: "audio/wav" });
}

/** صدى مُولَّد رياضياً / synthetic reverb impulse */
function impulse(ctx: BaseAudioContext, seconds = 2.4) {
  const len = Math.floor(ctx.sampleRate * seconds);
  const buf = ctx.createBuffer(2, len, ctx.sampleRate);
  for (let c = 0; c < 2; c++) {
    const d = buf.getChannelData(c);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 2.6);
  }
  return buf;
}

/** سلسلة المؤثرات على اللحن / melody effects chain */
function buildFxChain(ctx: BaseAudioContext, fx: MelodyFx): AudioNode {
  const input = ctx.createGain();
  const out = ctx.createGain();
  out.connect(ctx.destination);
  input.connect(out);

  if (fx.reverb) {
    const conv = ctx.createConvolver();
    conv.buffer = impulse(ctx);
    const wet = ctx.createGain();
    wet.gain.value = 0.6;
    input.connect(conv).connect(wet).connect(out);
  }
  if (fx.delay) {
    const d = ctx.createDelay(1);
    d.delayTime.value = 0.28;
    const fb = ctx.createGain();
    fb.gain.value = 0.32;
    const wet = ctx.createGain();
    wet.gain.value = 0.4;
    input.connect(d);
    d.connect(fb).connect(d);
    d.connect(wet).connect(out);
  }
  if (fx.chorus) {
    const d = ctx.createDelay(0.05);
    d.delayTime.value = 0.022;
    const lfo = ctx.createOscillator();
    const depth = ctx.createGain();
    lfo.frequency.value = 0.7;
    depth.gain.value = 0.006;
    lfo.connect(depth).connect(d.delayTime);
    lfo.start(0);
    const wet = ctx.createGain();
    wet.gain.value = 0.5;
    input.connect(d).connect(wet).connect(out);
  }
  return input;
}

export async function renderManualMelodyBuffer(opts: {
  notes: GridNote[];
  steps: number;
  bpm: number;
  instrument: MelodicId;
  rhythm: string | null;
  repeats?: number;
  fx?: MelodyFx;
}): Promise<AudioBuffer> {
  const {
    notes,
    steps,
    bpm,
    instrument,
    rhythm,
    repeats = 2,
    fx = { reverb: false, delay: false, chorus: false },
  } = opts;
  const eighth = 30 / bpm;
  const total = Math.max(2, steps * eighth * repeats + 2.5);
  const sampleRate = 44100;
  const ctx = new OfflineAudioContext(2, Math.ceil(total * sampleRate), sampleRate);

  const melody = new MelodyEngine(ctx, buildFxChain(ctx, fx));
  const def = rhythm ? new DefEngine(ctx as unknown as AudioContext) : null;
  const pattern = rhythm ? getRhythm(rhythm) : null;

  for (let r = 0; r < repeats; r++) {
    const base = r * steps * eighth;
    for (const n of notes) {
      const note = NOTES[n.row];
      if (!note) continue;
      const at = base + n.step * eighth;
      const fxKind = n.fx ?? "normal";
      const frequency = applyNoteCents(note.freq, n.cents ?? 0);
      if (fxKind === "arpeggio") {
        for (let i = 0; i < 4; i++) {
          melody.playNote(
            frequency * Math.pow(2, [0, 4, 7, 12][i]! / 12),
            instrument,
            eighth * 0.4,
            at + i * eighth * 0.25,
          );
        }
      } else {
        const mult = fxKind === "staccato" ? 0.5 : fxKind === "legato" ? 2.6 : 1.6;
        melody.playNote(frequency, instrument, eighth * mult, at);
      }
    }
    if (def && pattern) {
      for (let s = 0; s < steps; s++) {
        for (const hit of pattern.hits) {
          if (hit.pos === s % pattern.steps) def.playDef(hit.type, hit.vel * 0.8, base + s * eighth);
        }
      }
    }
  }

  return ctx.startRendering();
}

export async function renderManualMelodyBlob(
  opts: Parameters<typeof renderManualMelodyBuffer>[0],
): Promise<Blob> {
  return encodeWav(await renderManualMelodyBuffer(opts));
}

export async function renderManualMelody(
  opts: Parameters<typeof renderManualMelodyBuffer>[0],
): Promise<string> {
  return URL.createObjectURL(await renderManualMelodyBlob(opts));
}
