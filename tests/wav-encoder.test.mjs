import assert from "node:assert/strict";
import test from "node:test";
import { encodeWav } from "../src/lib/wav-encoder.ts";

function buffer(channels, sampleRate = 44100) {
  return {
    numberOfChannels: channels.length,
    length: channels[0]?.length ?? 0,
    sampleRate,
    getChannelData: index => channels[index],
  };
}

test("exported stereo WAV has exact RIFF, PCM, rate, size and interleaved sample bytes", async () => {
  const blob = encodeWav(buffer([
    Float32Array.from([-1, 0, 1]),
    Float32Array.from([0.5, -0.5, 0]),
  ]));
  const v = new DataView(await blob.arrayBuffer());
  const str = (pos, n) => String.fromCharCode(...new Uint8Array(v.buffer, pos, n));
  assert.equal(blob.type, "audio/wav");
  assert.equal(v.byteLength, 56);
  assert.equal(str(0, 4), "RIFF");
  assert.equal(v.getUint32(4, true), 48);
  assert.equal(str(8, 4), "WAVE");
  assert.equal(str(12, 4), "fmt ");
  assert.equal(v.getUint32(16, true), 16);
  assert.equal(v.getUint16(20, true), 1);
  assert.equal(v.getUint16(22, true), 2);
  assert.equal(v.getUint32(24, true), 44100);
  assert.equal(v.getUint32(28, true), 176400);
  assert.equal(v.getUint16(32, true), 4);
  assert.equal(v.getUint16(34, true), 16);
  assert.equal(str(36, 4), "data");
  assert.equal(v.getUint32(40, true), 12);
  assert.deepEqual(Array.from({ length: 6 }, (_, i) => v.getInt16(44 + i * 2, true)), [-32768, 16384, 0, -16384, 32767, 0]);
});

test("mono WAV clamps overflow and sanitizes nonfinite audio to silence", async () => {
  const blob = encodeWav(buffer([Float32Array.from([2, -2, NaN, Infinity, -Infinity, 0.25])], 48000));
  const v = new DataView(await blob.arrayBuffer());
  assert.equal(v.getUint16(22, true), 1);
  assert.equal(v.getUint32(24, true), 48000);
  assert.deepEqual(Array.from({ length: 6 }, (_, i) => v.getInt16(44 + i * 2, true)), [32767, -32768, 0, 0, 0, 8192]);
});

test("rejects malformed audio buffer metadata and mismatched channels", () => {
  assert.throws(() => encodeWav(buffer([Float32Array.from([0])], 0)), RangeError);
  assert.throws(() => encodeWav(buffer([], 44100)), RangeError);
  assert.throws(() => encodeWav(buffer([Float32Array.from([0, 1]), Float32Array.from([0])])), RangeError);
});
