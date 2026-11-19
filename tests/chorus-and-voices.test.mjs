import assert from "node:assert/strict";
import test from "node:test";
import {
  MAX_VOCAL_TAKES,
  defaultVocalTake,
  getMixHeadroom,
  planVocalClip,
  validateVocalTake,
} from "../src/lib/vocal-takes.ts";
import { isLocalInstrument, renderInstrumentVoice } from "../src/lib/instrument-voices.ts";
import { generateMelody } from "../src/lib/instrumental.ts";

test("separately recorded chorus layers have individual gain and alternate pan", () => {
  const blob = new Blob([new Uint8Array([1, 2, 3])], { type: "audio/webm" });
  const lead = defaultVocalTake(blob, 0, "lead");
  const left = defaultVocalTake(blob, 1, "chorus1");
  const right = defaultVocalTake(blob, 2, "chorus2");
  assert.equal(lead.role, "lead");
  assert.equal(lead.pan, 0);
  assert.equal(left.role, "chorus");
  assert.equal(left.pan, -0.4);
  assert.equal(right.pan, 0.4);
  validateVocalTake(lead);
  validateVocalTake(left);
  assert.throws(() => defaultVocalTake(blob, MAX_VOCAL_TAKES, "extra"), RangeError);
});

test("manual clip offset skips negative delays and starts positive delays without stretching", () => {
  const take = { gain: 0.75, pan: -0.4, offsetMs: -250, muted: false };
  assert.deepEqual(planVocalClip(3, take), {
    startSeconds: 0, skipSeconds: 0.25, endSeconds: 2.75, playSeconds: 2.75, gain: 0.75, pan: -0.4,
  });
  assert.deepEqual(planVocalClip(3, { ...take, offsetMs: 300 }), {
    startSeconds: 0.3, skipSeconds: 0, endSeconds: 3.3, playSeconds: 3, gain: 0.75, pan: -0.4,
  });
  assert.equal(planVocalClip(3, { ...take, muted: true }), null);
  assert.equal(planVocalClip(3, { ...take, gain: 0 }), null);
  assert.equal(planVocalClip(0.2, { ...take, offsetMs: -300 }), null);
  assert.throws(() => planVocalClip(3, { ...take, pan: 4 }), RangeError);
  assert.throws(() => planVocalClip(3, { ...take, offsetMs: 40000 }), RangeError);
  assert.ok(getMixHeadroom(3, true) < getMixHeadroom(1, false));
});

function makeVoice(instrument) {
  const samples = new Float32Array(32000);
  renderInstrumentVoice(samples, {
    instrument, sampleRate: 32000, startSample: 0, seconds: 0.5,
    frequency: 293.664767917, velocity: 0.85, gain: 0.7, seed: 12,
  });
  return samples;
}

function energy(data) {
  return data.reduce((sum, value) => sum + value * value, 0);
}

test("local synthesized instruments differ in envelope and timbre and remain deterministic", () => {
  const instruments = ["oud", "qanun", "nay", "piano", "electronic"];
  const results = instruments.map(makeVoice);
  for (const [index, samples] of results.entries()) {
    assert.deepEqual(samples, makeVoice(instruments[index]));
    assert.ok(samples.every(Number.isFinite));
    assert.ok(samples.some((sample) => Math.abs(sample) > 0.0005));
    assert.ok(samples.every((sample) => Math.abs(sample) <= 1));
    assert.equal(samples.at(-1), 0);
    assert.equal(isLocalInstrument(instruments[index]), true);
  }
  assert.ok(energy(results[0].slice(0, 600)) > energy(results[2].slice(0, 600)),
    "Oud pluck should attack before the breathy nay");
  assert.notDeepEqual(results[0], results[1], "Qanun and oud must not share the same voice model");
  assert.notDeepEqual(results[2], results[4], "Nay and electronic voices must differ");
  assert.equal(isLocalInstrument("fake-instrument"), false);
  assert.throws(() => renderInstrumentVoice(new Float32Array(10), {
    instrument: "nay", sampleRate: 32000, startSample: 0, seconds: 1,
    frequency: 40000, velocity: 1, gain: 1, seed: 1,
  }), RangeError);
});

test("maqam melody patterns occupy exactly four beats in every bar", () => {
  for (const maqam of ["بياتي", "حجاز", "راست", "نهاوند", "صبا", "كرد", "عجم"]) {
    const notes = generateMelody(maqam, 123, 6);
    for (let bar = 0; bar < 6; bar++) {
      const beats = notes.filter((note) => note.bar === bar).reduce((sum, note) => sum + note.beats, 0);
      assert.ok(Math.abs(beats - 4) < 1e-9, `${maqam} bar ${bar} had ${beats} beats`);
    }
  }
});
