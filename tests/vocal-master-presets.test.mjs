import assert from "node:assert/strict";
import test from "node:test";
import { getVocalMasterSettings, VOCAL_MASTER_PRESETS } from "../src/lib/vocal-master-presets.ts";

test("mastering profiles have valid EQ, dynamics and output ranges", () => {
  assert.equal(Object.keys(VOCAL_MASTER_PRESETS).length, 4);
  for (const preset of Object.keys(VOCAL_MASTER_PRESETS)) {
    const settings = getVocalMasterSettings(preset);
    assert.ok(settings.highPassHz >= 20 && settings.highPassHz <= 150);
    assert.ok(settings.compressorThresholdDb <= 0 && settings.compressorThresholdDb >= -60);
    assert.ok(settings.compressorRatio >= 1 && settings.compressorRatio <= 20);
    assert.ok(settings.outputGain > 0 && settings.outputGain <= 2);
    assert.ok([settings.presenceDb, settings.warmthDb, settings.airDb].every(Number.isFinite));
  }
});

test("profiles produce distinct sound processing parameters", () => {
  assert.ok(VOCAL_MASTER_PRESETS.strong.compressorRatio > VOCAL_MASTER_PRESETS.natural.compressorRatio);
  assert.ok(VOCAL_MASTER_PRESETS.warm.warmthDb > VOCAL_MASTER_PRESETS.clear.warmthDb);
  assert.ok(VOCAL_MASTER_PRESETS.clear.presenceDb > VOCAL_MASTER_PRESETS.natural.presenceDb);
  assert.throws(() => getVocalMasterSettings("unknown"), RangeError);
});
