import { DefEngine, getRhythm } from "./def-engine";
import { MelodyEngine, NOTES, type MelodicId } from "./melody-engine";

/**
 * تحويل اللحن المبني يدوياً إلى ملف WAV / render the manual grid to a WAV url.
 */

export type GridNote = { step: number; row: number };

function encodeWav(buffer: AudioBuffer): Blob {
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

export async function renderManualMelody(opts: {
  notes: GridNote[];
  steps: number;
  bpm: number;
  instrument: MelodicId;
  rhythm: string | null;
  repeats?: number;
}): Promise<string> {
  const { notes, steps, bpm, instrument, rhythm, repeats = 2 } = opts;
  const eighth = 30 / bpm;
  const total = Math.max(2, steps * eighth * repeats + 1.5);
  const sampleRate = 44100;
  const ctx = new OfflineAudioContext(2, Math.ceil(total * sampleRate), sampleRate);

  const melody = new MelodyEngine(ctx);
  const def = rhythm ? new DefEngine(ctx as unknown as AudioContext) : null;
  const pattern = rhythm ? getRhythm(rhythm) : null;

  for (let r = 0; r < repeats; r++) {
    const base = r * steps * eighth;
    for (const n of notes) {
      const note = NOTES[n.row];
      if (!note) continue;
      melody.playNote(note.freq, instrument, eighth * 1.6, base + n.step * eighth);
    }
    if (def && pattern) {
      for (let s = 0; s < steps; s++) {
        for (const hit of pattern.hits) {
          if (hit.pos === s % pattern.steps) def.playDef(hit.type, hit.vel * 0.8, base + s * eighth);
        }
      }
    }
  }

  const rendered = await ctx.startRendering();
  return URL.createObjectURL(encodeWav(rendered));
}
