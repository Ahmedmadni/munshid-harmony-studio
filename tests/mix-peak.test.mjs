import assert from "node:assert/strict";
import test from "node:test";
import { protectMixPeak } from "../src/lib/mix-peak.ts";

function rendered(...channels) {
  return { numberOfChannels: channels.length, length: channels[0]?.length ?? 0, getChannelData: index => channels[index] };
}

test("peak protection leaves quiet stereo mix byte-identical", () => {
  const left = Float32Array.from([0.2, -0.5, 0.8]);
  const right = Float32Array.from([-0.1, 0.4, 0.7]);
  const before = [Array.from(left), Array.from(right)];
  assert.equal(protectMixPeak(rendered(left, right)), 1);
  assert.deepEqual([Array.from(left), Array.from(right)], before);
});

test("overlapping loud chorus is attenuated without changing relative stereo balance", () => {
  const left = Float32Array.from([0.25, 2, -1.5]);
  const right = Float32Array.from([0.5, 1, -0.75]);
  const gain = protectMixPeak(rendered(left, right));
  assert.ok(Math.abs(gain - 0.49) < 1e-6);
  assert.ok(Math.abs(left[1] - 0.98) < 1e-6);
  assert.ok(Math.abs(right[1] - 0.49) < 1e-6);
  assert.ok(Math.abs(left[2] / right[2] - 2) < 1e-6);
  assert.ok([...left, ...right].every(value => Math.abs(value) <= 0.980001));
});

test("invalid peak ceilings and nonfinite audio fail before export", () => {
  assert.throws(() => protectMixPeak(rendered(Float32Array.from([0.5])), 1.2), RangeError);
  assert.throws(() => protectMixPeak(rendered(Float32Array.from([NaN]))), RangeError);
  assert.throws(() => protectMixPeak(rendered(Float32Array.from([Infinity]))), RangeError);
  assert.throws(() => protectMixPeak(rendered()), RangeError);
});
