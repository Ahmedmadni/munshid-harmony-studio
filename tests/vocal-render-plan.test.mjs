import test from "node:test";
import assert from "node:assert/strict";
import { getRenderableTakeIndices, clampMixPreviewSeconds, limitPlanToPreview, planPreviewFxWindow } from "../src/lib/vocal-render-plan.ts";
import { defaultVocalTake } from "../src/lib/vocal-takes.ts";

const make = (id, index) => defaultVocalTake(new Blob(["audio"]), index, id);

test("render preflight skips muted and zero-level tracks but preserves order", () => {
  const takes = [make("a", 0), make("b", 1), make("c", 2), make("d", 3)];
  takes[1].muted = true;
  takes[2].gain = 0;
  assert.deepEqual(getRenderableTakeIndices(takes), [0, 3]);
  assert.equal(takes[1].muted, true);
});

test("render preflight excludes empty and timeline-clipped segment tracks", () => {
  const takes = [make("a", 0), make("b", 1), make("c", 2)];
  takes[0].segments = [];
  takes[1].segments = [
    { id: "past", sourceStartMs: 0, durationMs: 100, timelineStartMs: 0 },
  ];
  takes[1].offsetMs = -200;
  takes[2].segments = [
    { id: "audible", sourceStartMs: 500, durationMs: 200, timelineStartMs: 1000 },
  ];
  assert.deepEqual(getRenderableTakeIndices(takes), [2]);
});

test("bounded preview values reject unbounded memory demands", () => {
  assert.equal(clampMixPreviewSeconds(undefined), undefined);
  assert.equal(clampMixPreviewSeconds(20), 20);
  for (const number of [0, 4, 46, 15.5, NaN, Infinity]) {
    assert.throws(() => clampMixPreviewSeconds(number), RangeError);
  }
});

test("preview clipping bounds PCM frames without altering the original clip", () => {
  const original = {
    startSeconds: 13, skipSeconds: 48, playSeconds: 90,
    endSeconds: 103, gain: 0.8, pan: -0.4,
  };
  const truncated = limitPlanToPreview(original, 20);
  assert.deepEqual(truncated, {
    startSeconds: 13, skipSeconds: 48, playSeconds: 7,
    endSeconds: 20, gain: 0.8, pan: -0.4,
  });
  assert.equal(original.playSeconds, 90);
  assert.equal(limitPlanToPreview(original, 12), null);
  assert.equal(limitPlanToPreview(original, 13.01), null);
  assert.throws(() => limitPlanToPreview(original, NaN), RangeError);
});

test("preview preflight skips clips starting outside the short review window", () => {
  const takes = [make("lead", 0), make("late", 1), make("clip", 2)];
  takes[1].offsetMs = 25000;
  takes[2].segments = [
    { id: "late-clip", sourceStartMs: 125000, durationMs: 15000, timelineStartMs: 22000 },
  ];
  assert.deepEqual(getRenderableTakeIndices(takes, 20), [0]);
  assert.deepEqual(getRenderableTakeIndices(takes), [0, 1, 2]);
  takes[2].segments[0].timelineStartMs = 18000;
  assert.deepEqual(getRenderableTakeIndices(takes, 20), [0, 2]);
});

test("preview FX renders a bounded source window even for late source segments", () => {
  const clip = { startSeconds: 0, skipSeconds: 145, playSeconds: 20,
    endSeconds: 20, gain: 1, pan: 0 };
  assert.deepEqual(planPreviewFxWindow(clip), {
    startSeconds: 144.75, durationSeconds: 20.25, skipSeconds: 0.25,
  });
  assert.equal(clip.skipSeconds, 145);
  assert.equal(clip.playSeconds, 20);
  assert.deepEqual(planPreviewFxWindow({ ...clip, skipSeconds: 0 }), {
    startSeconds: 0, durationSeconds: 20, skipSeconds: 0,
  });
  assert.deepEqual(planPreviewFxWindow({ ...clip, skipSeconds: 0.1 }), {
    startSeconds: 0, durationSeconds: 20.1, skipSeconds: 0.1,
  });
  for (const invalid of [-1, 1.1, NaN, Infinity]) {
    assert.throws(() => planPreviewFxWindow(clip, invalid), RangeError);
  }
});
