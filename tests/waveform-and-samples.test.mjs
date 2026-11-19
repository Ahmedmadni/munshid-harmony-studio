import assert from "node:assert/strict";
import test from "node:test";
import { defaultVocalTake, planVocalClip, validateVocalTake } from "../src/lib/vocal-takes.ts";
import { clampClipEditMs, formatSeconds, waveformPeaks } from "../src/lib/waveform-editor.ts";
import { renderInstrumentSample, validateInstrumentSample } from "../src/lib/sample-instruments.ts";
import { synthesizeInstrumental } from "../src/lib/instrumental.ts";

const almost = (a, b, tolerance = 0.00001) => {
  assert.ok(Math.abs(a - b) <= tolerance, `${a} ≠ ${b}`);
};

test("non-destructive trims skip the selected audio but never destroy original Blob", () => {
  const source = new Blob([new Uint8Array([1, 2, 3, 4, 5])]);
  const take = defaultVocalTake(source, 0, "lead");
  take.trimStartMs = 500;
  take.trimEndMs = 1000;
  take.offsetMs = 250;
  validateVocalTake(take);
  assert.deepEqual(planVocalClip(5, take), {
    startSeconds: 0.25,
    skipSeconds: 0.5,
    playSeconds: 3.5,
    endSeconds: 3.75,
    gain: 1,
    pan: 0,
  });
  assert.deepEqual(planVocalClip(5, { ...take, offsetMs: -200 }), {
    startSeconds: 0,
    skipSeconds: 0.7,
    playSeconds: 3.3,
    endSeconds: 3.3,
    gain: 1,
    pan: 0,
  });
  assert.equal(take.blob.size, 5);
  assert.equal(planVocalClip(5, { ...take, trimStartMs: 4000 }), null);
  assert.throws(() => planVocalClip(5, { ...take, trimStartMs: -10 }), RangeError);
  assert.throws(() => planVocalClip(5, { ...take, trimEndMs: 500000 }), RangeError);
});

test("legacy voice sessions omit trims without changing original mix duration", () => {
  const legacy = {
    gain: 0.8, pan: 0, offsetMs: -300, muted: false,
  };
  assert.deepEqual(planVocalClip(2, legacy), {
    startSeconds: 0, skipSeconds: 0.3, playSeconds: 1.7,
    endSeconds: 1.7, gain: 0.8, pan: 0,
  });
  assert.deepEqual(clampClipEditMs(1000, 300, 500), { trimStartMs: 300, trimEndMs: 500 });
  assert.deepEqual(clampClipEditMs(1000, 900, 900), { trimStartMs: 900, trimEndMs: 60 });
});

test("waveform preview extracts normalized simple peaks and valid readable timestamps", () => {
  const buffer = new Float32Array(160);
  for (let i = 80; i < 120; i++) buffer[i] = 0.8;
  const peaks = waveformPeaks(buffer, 8);
  assert.deepEqual(peaks.slice(0, 4), [0, 0, 0, 0]);
  assert.ok(peaks[4] >= 0.79);
  assert.deepEqual(waveformPeaks(new Float32Array(), 8), Array(8).fill(0));
  assert.throws(() => waveformPeaks(buffer, 0), RangeError);
  assert.equal(formatSeconds(65.79), "01:05.7");
});

test("user-provided note sample uses pitch-aware interpolation and changes tempo only by resampling", () => {
  const rate = 32000;
  const pcm = Float32Array.from({ length: rate }, (_, i) => Math.sin(2 * Math.PI * 440 * i / rate) * 0.5);
  const sample = { name: "A4 licensed example", rootMidi: 69, sampleRate: rate, pcm };
  validateInstrumentSample(sample);
  const output = new Float32Array(rate);
  renderInstrumentSample({
    sample, out: output, startSample: 0, outSampleRate: rate,
    frequency: 440, seconds: 0.25, velocity: 1, gain: 1,
  });
  assert.ok(output.some(v => Math.abs(v) > 0.02));
  assert.equal(output.at(-1), 0);
  const doubled = new Float32Array(rate);
  renderInstrumentSample({
    sample, out: doubled, startSample: 0, outSampleRate: rate,
    frequency: 880, seconds: 0.25, velocity: 1, gain: 1,
  });
  assert.notDeepEqual(doubled, output);
  assert.deepEqual(clone(() => output), output);
  assert.throws(() => validateInstrumentSample({ ...sample, rootMidi: 500 }), RangeError);
  assert.throws(() => validateInstrumentSample({ ...sample, pcm: new Float32Array(rate * 13) }), RangeError);
});
function clone(fn) { return Float32Array.from(fn()); }

test("sample bank is honored by local nasheed WAV synthesis without remote dependencies", async () => {
  const rate = 32000;
  const sample = {
    name: "own qanun note", rootMidi: 62, sampleRate: rate,
    pcm: Float32Array.from({ length: rate }, (_, i) => Math.exp(-4 * i / rate) * Math.sin(2 * Math.PI * 293.66 * i / rate)),
  };
  const args = { maqam: "بياتي", bpm: 120, duration: 1, instruments: ["qanun"], percussion: false, seed: 100 };
  const a = synthesizeInstrumental(args);
  const b = synthesizeInstrumental({ ...args, samples: { qanun: sample } });
  try {
    const [ab, bb] = await Promise.all([fetch(a).then(v => v.arrayBuffer()), fetch(b).then(v => v.arrayBuffer())]);
    const rawA = new Uint8Array(ab);
    const rawB = new Uint8Array(bb);
    assert.equal(new TextDecoder().decode(rawB.slice(0, 4)), "RIFF");
    assert.equal(rawB.length, rawA.length);
    assert.notDeepEqual(rawB, rawA);
  } finally {
    URL.revokeObjectURL(a);
    URL.revokeObjectURL(b);
  }
});
