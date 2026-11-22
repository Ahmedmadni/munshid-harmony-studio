import assert from "node:assert/strict";
import test from "node:test";
import { splitSegment, initialVocalSegment, planVocalSegment, validateSegments, defaultVocalTake, validateVocalTake } from "../src/lib/vocal-takes.ts";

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

test("persisted segment data is validated before audio rendering", () => {
  const take = defaultVocalTake(new Blob([new Uint8Array([1])]), 0, "lead");
  take.segments = [{ id: "x", sourceStartMs: 0, durationMs: 500, timelineStartMs: 0 }];
  validateVocalTake(take);
  take.segments[0].durationMs = -1;
  assert.throws(() => validateVocalTake(take), RangeError);
  take.segments = [{ id: "x", sourceStartMs: 0, durationMs: 500, timelineStartMs: 0, fadeInMs: 400, fadeOutMs: 400 }];
  assert.throws(() => validateVocalTake(take), RangeError);
});

test("negative take offsets trim only segments that actually cross timeline zero", () => {
  const blob = new Blob([new Uint8Array([1])]);
  const take = defaultVocalTake(blob, 0, "lead");
  take.offsetMs = -1500;
  const first = { id: "first", sourceStartMs: 0, durationMs: 2000, timelineStartMs: 0 };
  const later = { id: "later", sourceStartMs: 2000, durationMs: 2000, timelineStartMs: 3000 };
  const a = planVocalSegment(first, take);
  const b = planVocalSegment(later, take);
  assert.equal(a.startSeconds, 0);
  assert.equal(a.skipSeconds, 1.5);
  assert.equal(a.playSeconds, 0.5);
  assert.equal(b.startSeconds, 1.5);
  assert.equal(b.skipSeconds, 2);
  assert.equal(b.playSeconds, 2);
  assert.equal(planVocalSegment({ ...first, durationMs: 1000 }, take), null);
});

test("positive take offsets preserve source positions for split clips", () => {
  const take = defaultVocalTake(new Blob([new Uint8Array([1])]), 0, "lead");
  take.offsetMs = 250;
  const plan = planVocalSegment({ id: "a", sourceStartMs: 800, durationMs: 500, timelineStartMs: 1200 }, take);
  assert.equal(plan.startSeconds, 1.45);
  assert.equal(plan.skipSeconds, 0.8);
  assert.equal(plan.endSeconds, 1.95);
});

test("entering and leaving clip mode preserves the original offset and trim settings", () => {
  const take = defaultVocalTake(new Blob([new Uint8Array([1])]), 0, "lead");
  take.offsetMs = -750;
  take.trimStartMs = 250;
  take.trimEndMs = 400;
  const initial = initialVocalSegment(4000, take);
  assert.deepEqual(initial, { id: "clip-1", sourceStartMs: 250, durationMs: 3350, timelineStartMs: 0 });
  assert.equal(take.offsetMs, -750);
  assert.equal(take.trimStartMs, 250);
  assert.equal(take.trimEndMs, 400);
  assert.equal(planVocalSegment(initial, take).skipSeconds, 1);
  take.segments = [initial];
  validateVocalTake(take);
  take.segments = undefined;
  assert.equal(take.offsetMs, -750);
  assert.equal(take.trimStartMs, 250);
});

test("deleting the last segment makes a track silent without losing the source blob", () => {
  const take = defaultVocalTake(new Blob([new Uint8Array([1])]), 0, "lead");
  take.segments = [];
  validateVocalTake(take);
  assert.equal(take.blob.size, 1);
  assert.deepEqual(take.segments, []);
  assert.throws(() => initialVocalSegment(79, take), RangeError);
});
