import assert from "node:assert/strict";
import test from "node:test";
import { splitSegment, planVocalSegment, validateSegments, defaultVocalTake, validateVocalTake } from "../src/lib/vocal-takes.ts";

test("split preserves source content and timeline continuity without editing original audio", () => {
  const original = { id: "clip", sourceStartMs: 500, durationMs: 2000, timelineStartMs: 1000 };
  const [left, right] = splitSegment(original, 750);
  assert.deepEqual(left, { ...original, durationMs: 750, fadeInMs: 0, fadeOutMs: 0 });
  assert.deepEqual(right, { id: "clip-split-750", sourceStartMs: 1250, durationMs: 1250, timelineStartMs: 1750, fadeInMs: 0, fadeOutMs: 0 });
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

test("fades preserve only external boundaries across arbitrary splits", () => {
  const original = { id: "fade", sourceStartMs: 0, durationMs: 4000, timelineStartMs: 1000, fadeInMs: 250, fadeOutMs: 500 };
  const [left, right] = splitSegment(original, 1500);
  assert.equal(left.fadeInMs, 250);
  assert.equal(left.fadeOutMs, 0);
  assert.equal(right.fadeInMs, 0);
  assert.equal(right.fadeOutMs, 500);
  validateSegments([left, right]);
  assert.throws(() => validateSegments([{ ...original, fadeInMs: 2500, fadeOutMs: 2000 }]), RangeError);
  assert.throws(() => validateSegments([{ ...original, fadeInMs: -10 }]), RangeError);
});

test("vocal take validation rejects corrupt stored segment lists before export", () => {
  const blob = new Blob([new Uint8Array([1, 2, 3])]);
  const take = defaultVocalTake(blob, 0, "lead");
  take.segments = [{ id: "bad", sourceStartMs: -1, durationMs: 1000, timelineStartMs: 0 }];
  assert.throws(() => validateVocalTake(take), RangeError);
  take.segments = [{ id: "ok", sourceStartMs: 0, durationMs: 1000, timelineStartMs: 0, fadeInMs: 10, fadeOutMs: 10 }];
  assert.doesNotThrow(() => validateVocalTake(take));
  take.segments = undefined;
  assert.doesNotThrow(() => validateVocalTake(take));
});

test("segment export placement respects both positive and negative offsets", () => {
  const clip = { id: "clip", sourceStartMs: 1000, durationMs: 2000, timelineStartMs: 500 };
  assert.deepEqual(planVocalSegment(clip, 5, 250), {
    startSeconds: 0.75, skipSeconds: 1, playSeconds: 2, endSeconds: 2.75,
  });
  assert.deepEqual(planVocalSegment(clip, 5, -1000), {
    startSeconds: 0, skipSeconds: 1.5, playSeconds: 1.5, endSeconds: 1.5,
  });
  assert.equal(planVocalSegment(clip, 5, -3000), null);
  assert.throws(() => planVocalSegment({ ...clip, durationMs: 5000 }, 5, 0), RangeError);
});
