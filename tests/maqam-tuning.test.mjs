import assert from "node:assert/strict";
import test from "node:test";
import {
  MAQAM_INTERVALS_CENTS,
  TONIC_OPTIONS,
  defaultTuning,
  frequencyToMidiPitch,
  getDefaultTonicMidi,
  getMaqamFrequencies,
  getMaqamStepsCents,
  midiToFrequency,
  normalizeTuning,
} from "../src/lib/maqam-tuning.ts";
import { generateMelody, synthesizeInstrumental } from "../src/lib/instrumental.ts";
import { applyNoteCents, manualMidiCents } from "../src/lib/note-tuning.ts";
import { buildMidi } from "../src/lib/midi-export.ts";

const near = (actual, expected, precision = 0.0001) => {
  assert.ok(Math.abs(actual - expected) <= precision,
    `Expected ${actual} close to ${expected}`);
};

test("every starter maqam has 7 ascending degrees and an explicit tonic", () => {
  assert.equal(TONIC_OPTIONS[0].midi, 48);
  assert.equal(TONIC_OPTIONS.at(-1).midi, 72);
  for (const maqam of Object.keys(MAQAM_INTERVALS_CENTS)) {
    const profile = defaultTuning(maqam);
    assert.ok(profile.tonicMidi === 60 || profile.tonicMidi === 62);
    const notes = getMaqamFrequencies(maqam, profile);
    assert.equal(notes.length, 7);
    near(notes[0], midiToFrequency(getDefaultTonicMidi(maqam)));
    for (let i = 1; i < notes.length; i++) {
      assert.ok(notes[i] > notes[i - 1], `Maqam ${maqam} is not ascending`);
    }
  }
  // Previously all modes played at 220 Hz regardless of their displayed tonic.
  near(getMaqamFrequencies("بياتي")[0], 293.664767917, 0.001);
  near(getMaqamFrequencies("راست")[0], 261.625565301, 0.001);
});

test("microtonal cents correction changes only the intended scale degree", () => {
  const root = getMaqamFrequencies("بياتي");
  const adjusted = getMaqamFrequencies("بياتي", {
    tonicMidi: 62,
    degreeAdjustmentsCents: [15, 30, -20, 0, 0, 0, 0],
  });
  near(adjusted[0], root[0]);
  near(adjusted[1] / root[1], Math.pow(2, 30 / 1200));
  near(adjusted[2] / root[2], Math.pow(2, -20 / 1200));
  near(adjusted[3], root[3]);

  const shifted = getMaqamFrequencies("بياتي", { tonicMidi: 64 });
  near(shifted[0] / root[0], Math.pow(2, 2 / 12));
  near(shifted[3] / root[3], Math.pow(2, 2 / 12));
});

test("sanitize invalid tonic and impossible cents values before audio rendering", () => {
  const profile = normalizeTuning({
    tonicMidi: 800,
    degreeAdjustmentsCents: [20, 200, -300, Number.NaN, 2.8],
  }, "حجاز");
  assert.equal(profile.tonicMidi, 62);
  assert.deepEqual(profile.degreeAdjustmentsCents, [0, 50, -50, 0, 3, 0, 0]);
  const scale = getMaqamStepsCents("حجاز", profile.degreeAdjustmentsCents);
  assert.equal(scale[1], 150);
  assert.equal(scale[2], 350);
  assert.throws(() => midiToFrequency(200), RangeError);
  assert.throws(() => frequencyToMidiPitch(0), RangeError);
});

test("frequency to MIDI includes a cents offset instead of rounding away microtones", () => {
  const dHalfFlat = midiToFrequency(61.5);
  const pitch = frequencyToMidiPitch(dHalfFlat);
  assert.ok(pitch.midi === 61 || pitch.midi === 62);
  near(midiToFrequency(pitch.midi + pitch.cents / 100), dHalfFlat);
});

test("seeded melody stays deterministic with an editable 7-degree scale", () => {
  const base = generateMelody("بياتي", 435, 8);
  const altered = generateMelody("بياتي", 435, 8, {
    degreeAdjustmentsCents: [0, 20, 0, 0, 0, 0, 0],
  });
  assert.deepEqual(base, generateMelody("بياتي", 435, 8));
  assert.equal(base.length, altered.length);
  const modified = altered.filter((note, i) => Math.abs(note.degree - base[i].degree) > 0.00001);
  assert.ok(modified.length > 0);
  for (const item of modified) assert.equal(item.scaleIndex, 1);
  assert.ok(base.every((note) => Number.isFinite(note.degree) && Number.isFinite(note.velocity)));
  assert.equal(base.at(-1).degree, 0);
});

test("experimental change switches pitch sets at a specified bar without changing tonic", () => {
  const notes = generateMelody("حجاز", 2026, 8, {
    transition: { targetMaqam: "راست", startBar: 4 },
  });
  assert.ok(notes.some((note) => note.bar === 3 && note.maqam === "حجاز"));
  assert.ok(notes.some((note) => note.bar === 4 && note.maqam === "راست"));
  assert.ok(notes.every((note) => (note.bar < 4 ? note.maqam === "حجاز" : note.maqam === "راست")));
  const transitionStart = notes.find((note) => note.bar === 4);
  assert.ok(transitionStart);
  assert.ok(Number.isFinite(transitionStart.degree));
});

test("synthesizer emits a RIFF WAV for a short corrected maqam phrase", async () => {
  const url = synthesizeInstrumental({
    maqam: "راست",
    bpm: 120,
    duration: 1,
    instruments: ["nay"],
    percussion: false,
    tonicMidi: 60,
    degreeAdjustmentsCents: [0, 0, 35, 0, 0, 0, 0],
    seed: 22,
  });
  try {
    const response = await fetch(url);
    assert.ok(response.ok);
    const bytes = new Uint8Array(await response.arrayBuffer());
    assert.equal(new TextDecoder().decode(bytes.slice(0, 4)), "RIFF");
    assert.equal(new TextDecoder().decode(bytes.slice(8, 12)), "WAVE");
    assert.equal(bytes.byteLength, 44 + 22050 * 2);
  } finally {
    URL.revokeObjectURL(url);
  }
});

test("manual note cents are identical for audio pitch and MIDI pitch bend", async () => {
  const base = midiToFrequency(62);
  near(applyNoteCents(base, 25), midiToFrequency(62.25));
  const halfFlatBase = midiToFrequency(61.5);
  near(applyNoteCents(halfFlatBase, 25), midiToFrequency(61.75));
  assert.equal(manualMidiCents(true, 25), -25);
  assert.equal(manualMidiCents(false, -25), -25);
  const midi = await buildMidi([
    { step: 0, midi: 62, length: 1, cents: manualMidiCents(true, 25) },
    { step: 1, midi: 62, length: 1, cents: manualMidiCents(false, 25) },
  ], 88).arrayBuffer();
  const bytes = new Uint8Array(midi);
  assert.equal(new TextDecoder().decode(bytes.slice(0, 4)), "MThd");
  assert.ok(bytes.includes(0xe1));
  assert.ok(bytes.includes(0xe2));
  assert.throws(() => applyNoteCents(base, 500), RangeError);
});
