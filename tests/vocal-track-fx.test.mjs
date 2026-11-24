import test from "node:test";
import assert from "node:assert/strict";
import { defaultVocalTake, validateVocalTake } from "../src/lib/vocal-takes.ts";

test("per-track effects default to non-destructive unset overrides", () => {
  const take = defaultVocalTake(new Blob(["audio"]), 0, "lead");
  assert.equal(take.reverbLevel, undefined);
  assert.equal(take.compressionLevel, undefined);
  assert.equal(take.offlineFxEnabled, undefined);
  assert.doesNotThrow(() => validateVocalTake(take));
});

test("per-track effects allow valid explicit controls", () => {
  const take = defaultVocalTake(new Blob(["audio"]), 0, "lead");
  take.offlineFxEnabled = true;
  take.reverbLevel = 0;
  take.compressionLevel = 100;
  assert.doesNotThrow(() => validateVocalTake(take));
});

test("per-track effects reject invalid values before mix rendering", () => {
  for (const value of [-1, 101, 4.5, Infinity, NaN]) {
    const take = defaultVocalTake(new Blob(["audio"]), 0, "lead");
    take.reverbLevel = value;
    assert.throws(() => validateVocalTake(take), RangeError);
    take.reverbLevel = 40;
    take.compressionLevel = value;
    assert.throws(() => validateVocalTake(take), RangeError);
  }
  const take = defaultVocalTake(new Blob(["audio"]), 0, "lead");
  take.offlineFxEnabled = "yes";
  assert.throws(() => validateVocalTake(take), RangeError);
});
