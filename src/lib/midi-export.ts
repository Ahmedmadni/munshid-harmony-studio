/**
 * تصدير MIDI بسيط بدون مكتبات خارجية / minimal MIDI file writer.
 * أرباع الأنغام تُقرَّب لأقرب نصف درجة لأن MIDI القياسي لا يدعمها.
 */

export type MidiNote = { step: number; midi: number; length: number };

const TPQ = 480; // نبضة لكل ربع / ticks per quarter

function varLen(value: number): number[] {
  const bytes = [value & 0x7f];
  let v = value >> 7;
  while (v > 0) {
    bytes.unshift((v & 0x7f) | 0x80);
    v >>= 7;
  }
  return bytes;
}

function chunk(id: string, data: number[]): number[] {
  const len = data.length;
  return [
    ...id.split("").map((c) => c.charCodeAt(0)),
    (len >> 24) & 0xff,
    (len >> 16) & 0xff,
    (len >> 8) & 0xff,
    len & 0xff,
    ...data,
  ];
}

/** step = خطوة بمقدار ثُمن / each step is an eighth note */
export function buildMidi(notes: MidiNote[], bpm: number): Blob {
  const ticksPerStep = TPQ / 2;
  const events: { tick: number; data: number[] }[] = [];

  for (const n of notes) {
    events.push({ tick: n.step * ticksPerStep, data: [0x90, n.midi & 0x7f, 96] });
    events.push({ tick: (n.step + n.length) * ticksPerStep, data: [0x80, n.midi & 0x7f, 0] });
  }
  events.sort((a, b) => a.tick - b.tick);

  const usPerQuarter = Math.round(60000000 / bpm);
  const track: number[] = [
    ...varLen(0),
    0xff,
    0x51,
    0x03,
    (usPerQuarter >> 16) & 0xff,
    (usPerQuarter >> 8) & 0xff,
    usPerQuarter & 0xff,
  ];

  let last = 0;
  for (const e of events) {
    track.push(...varLen(e.tick - last), ...e.data);
    last = e.tick;
  }
  track.push(...varLen(0), 0xff, 0x2f, 0x00);

  const header = chunk("MThd", [0, 0, 0, 1, (TPQ >> 8) & 0xff, TPQ & 0xff]);
  const bytes = new Uint8Array([...header, ...chunk("MTrk", track)]);
  return new Blob([bytes], { type: "audio/midi" });
}
