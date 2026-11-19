import assert from "node:assert/strict";
import test from "node:test";
import { buildMidi } from "../src/lib/midi-export.ts";

const bytesOf = async (notes, bpm = 88) =>
  new Uint8Array(await buildMidi(notes, bpm).arrayBuffer());

function containsSequence(bytes, sequence) {
  return bytes.some((_, i) => sequence.every((byte, j) => bytes[i + j] === byte));
}

test("writes a valid format 0 MIDI file with tempo and end marker", async () => {
  const data = await bytesOf([{ step: 0, midi: 60, length: 1 }], 120);
  assert.equal(new TextDecoder().decode(data.slice(0, 4)), "MThd");
  assert.equal(new TextDecoder().decode(data.slice(14, 18)), "MTrk");
  assert.ok(containsSequence(data, [0xff, 0x51, 0x03, 0x07, 0xa1, 0x20]));
  assert.ok(containsSequence(data, [0xff, 0x2f, 0x00]));
  assert.ok(containsSequence(data, [0x90, 60, 96]));
});

test("preserves half-flat notes with a separate channel and -50-cent bend", async () => {
  const data = await bytesOf([
    { step: 0, midi: 62, length: 1, cents: -50 },
    { step: 0, midi: 60, length: 1 },
  ]);
  // 14-bit pitch-bend value 6144 = LSB 0, MSB 48.
  assert.ok(containsSequence(data, [0xe1, 0, 48]));
  assert.ok(containsSequence(data, [0x91, 62, 96]));
  assert.ok(containsSequence(data, [0x90, 60, 96]));
});

test("rejects malformed notes instead of producing corrupt MIDI", () => {
  assert.throws(() => buildMidi([{ step: -1, midi: 60, length: 1 }], 90), RangeError);
  assert.throws(() => buildMidi([{ step: 1, midi: 128, length: 1 }], 90), RangeError);
  assert.throws(() => buildMidi([{ step: 1, midi: 60, length: 1 }], 0), RangeError);
  assert.throws(() => buildMidi([{ step: 1, midi: 60, length: 1, cents: -250 }], 90), RangeError);
});
