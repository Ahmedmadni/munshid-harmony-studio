import test from "node:test";
import assert from "node:assert/strict";
import { prepareSoloAuditionTake } from "../src/lib/mixer-audition.ts";
import { defaultVocalTake } from "../src/lib/vocal-takes.ts";

test("solo audition restores inaudible track without changing original settings", () => {
  const original = defaultVocalTake(new Blob(["voice"]), 0, "a");
  original.muted = true;
  original.gain = 0;
  original.pan = -0.6;
  original.offsetMs = 12000;
  const result = prepareSoloAuditionTake(original);
  assert.equal(result.muted, false);
  assert.equal(result.gain, 1);
  assert.equal(result.offsetMs, 0);
  assert.equal(result.pan, -0.6);
  assert.equal(original.muted, true);
  assert.equal(original.gain, 0);
  assert.equal(original.offsetMs, 12000);
});

test("solo audition preserves trims, effects and relative segment gaps", () => {
  const original = defaultVocalTake(new Blob(["voice"]), 1, "b");
  original.trimStartMs = 150;
  original.reverbLevel = 42;
  original.segments = [
    { id: "s1", sourceStartMs: 200, durationMs: 600, timelineStartMs: 2300 },
    { id: "s2", sourceStartMs: 900, durationMs: 450, timelineStartMs: 4800 },
  ];
  const result = prepareSoloAuditionTake(original);
  assert.equal(result.trimStartMs, 150);
  assert.equal(result.reverbLevel, 42);
  assert.equal(result.segments[0].timelineStartMs, 0);
  assert.equal(result.segments[1].timelineStartMs, 2500);
  assert.equal(original.segments[0].timelineStartMs, 2300);
  assert.equal(result.gain, original.gain);
});

test("invalid tracks cannot be auditioned", () => {
  const original = defaultVocalTake(new Blob(["voice"]), 0, "c");
  original.gain = -5;
  assert.throws(() => prepareSoloAuditionTake(original), RangeError);
});
