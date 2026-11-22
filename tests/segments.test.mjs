import assert from "node:assert/strict";
import test from "node:test";
import { splitSegment, validateSegments, defaultVocalTake, validateVocalTake } from "../src/lib/vocal-takes.ts";

test("split preserves source content and timeline continuity without editing original audio", () => {
  const original = { id: "clip", sourceStartMs: 500, durationMs: 2000, timelineStartMs: 1000 };
  const [left, right] = splitSegment(original, 750);
  assert.deepEqual(left, { ...original, durationMs: 750 });
  assert.deepEqual(right, { id: "clip-split-750", sourceStartMs: 1250, durationMs: 1250, timelineStartMs: 1750 });
  assert.equal(original.durationMs, 2000);
  validateSegments([left, right]);
});

test("segments reject zero lengths, duplicates, out of range source positions", () => {
  const s = { id: "a", sourceStartMs: 0, durationMs: 500, timelineStartMs: 0 };
  assert.throws(() => splitSegment(s, 10), RangeError);
  assert.throws(() => validateSegments([s, s]), RangeError);
  assert.throws(() => validateSegments([{ ...s, durationMs: 0 }]), RangeError);
  assert.throws(() => validateSegments([{ ...s, sourceStartMs: 179900, durationMs: 500 }]), RangeError);
  const take = defaultVocalTake(new Blob([new Uint8Array([1])]), 0, "lead");
  take.segments = [s];
  validateVocalTake(take);
  assert.equal(take.blob.size, 1);
});
