/**
 * Standard MIDI file writer with per-channel pitch bends for microtonal notes.
 *
 * MIDI note numbers are semitone-based, but pitch-bend channels preserve
 * half-flat and half-sharp notes in compatible players. A ±2 semitone bend
 * range is established with RPN 0,0 on every used channel.
 */
export type MidiNote = { step: number; midi: number; length: number; cents?: number };

const TPQ = 480;
const TICKS_PER_STEP = TPQ / 2;
const AVAILABLE_CHANNELS = [0, 1, 2, 3, 4, 5, 6, 7, 8, 10, 11, 12, 13, 14, 15];

type Event = { tick: number; order: number; data: number[] };

function varLen(value: number): number[] {
  if (!Number.isSafeInteger(value) || value < 0 || value > 0x0fffffff) {
    throw new RangeError("Invalid MIDI delta-time");
  }
  const bytes = [value & 0x7f];
  let remaining = value >>> 7;
  while (remaining > 0) {
    bytes.unshift((remaining & 0x7f) | 0x80);
    remaining >>>= 7;
  }
  return bytes;
}

function chunk(id: string, data: number[]): number[] {
  const len = data.length;
  return [
    ...id.split("").map((char) => char.charCodeAt(0)),
    (len >>> 24) & 0xff,
    (len >>> 16) & 0xff,
    (len >>> 8) & 0xff,
    len & 0xff,
    ...data,
  ];
}

function tuningEvents(channel: number, cents: number): Event[] {
  // RPN 0,0 = pitch-bend sensitivity, set to ±2 semitones.
  const cc = (controller: number, value: number): Event => ({
    tick: 0,
    order: 0,
    data: [0xb0 | channel, controller, value],
  });
  const bend = Math.round(8192 + (cents / 200) * 8192);
  if (bend < 0 || bend > 16383) {
    throw new RangeError("MIDI pitch bend is limited to ±200 cents");
  }
  return [
    cc(101, 0),
    cc(100, 0),
    cc(6, 2),
    cc(38, 0),
    cc(101, 127),
    cc(100, 127),
    { tick: 0, order: 1, data: [0xe0 | channel, bend & 0x7f, (bend >> 7) & 0x7f] },
  ];
}

/** One grid step is one eighth note. */
export function buildMidi(notes: MidiNote[], bpm: number): Blob {
  if (!Number.isFinite(bpm) || bpm < 1 || bpm > 1000) {
    throw new RangeError("Invalid MIDI tempo");
  }

  const offsets = [0, ...new Set(notes.map((note) => note.cents ?? 0))];
  const uniqueOffsets = [...new Set(offsets)];
  if (uniqueOffsets.length > AVAILABLE_CHANNELS.length) {
    throw new RangeError("Too many independent microtonal MIDI channels");
  }
  const channelForCents = new Map(
    uniqueOffsets.map((cents, i) => [cents, AVAILABLE_CHANNELS[i]!] as const),
  );
  const events: Event[] = [];
  for (const cents of uniqueOffsets) {
    events.push(...tuningEvents(channelForCents.get(cents)!, cents));
  }

  for (const note of notes) {
    if (
      !Number.isInteger(note.step) ||
      note.step < 0 ||
      !Number.isInteger(note.length) ||
      note.length <= 0 ||
      !Number.isInteger(note.midi) ||
      note.midi < 0 ||
      note.midi > 127
    ) {
      throw new RangeError("Invalid MIDI note");
    }
    const channel = channelForCents.get(note.cents ?? 0)!;
    const start = note.step * TICKS_PER_STEP;
    const end = (note.step + note.length) * TICKS_PER_STEP;
    events.push({ tick: start, order: 3, data: [0x90 | channel, note.midi, 96] });
    events.push({ tick: end, order: 2, data: [0x80 | channel, note.midi, 0] });
  }

  events.sort((a, b) => a.tick - b.tick || a.order - b.order);
  const usPerQuarter = Math.round(60000000 / bpm);
  const track: number[] = [
    0,
    0xff,
    0x51,
    0x03,
    (usPerQuarter >> 16) & 0xff,
    (usPerQuarter >> 8) & 0xff,
    usPerQuarter & 0xff,
  ];
  let previousTick = 0;
  for (const event of events) {
    track.push(...varLen(event.tick - previousTick), ...event.data);
    previousTick = event.tick;
  }
  track.push(0, 0xff, 0x2f, 0);

  const header = chunk("MThd", [0, 0, 0, 1, (TPQ >> 8) & 0xff, TPQ & 0xff]);
  const bytes = new Uint8Array([...header, ...chunk("MTrk", track)]);
  return new Blob([bytes], { type: "audio/midi" });
}
