import test from "node:test";
import assert from "node:assert/strict";
import { inspectPcm16Wav, readPcm16WavWindow } from "../src/lib/pcm16-wav-preview.ts";

function writeTag(view, at, value) {
  for (let i = 0; i < value.length; i++) view.setUint8(at + i, value.charCodeAt(i));
}
function makeWav({ channels = 1, sampleRate = 8000, frames = 80000, junk = false } = {}) {
  const dataBytes = frames * channels * 2;
  const junkBytes = junk ? 12 : 0;
  const out = new ArrayBuffer(44 + junkBytes + dataBytes);
  const v = new DataView(out);
  writeTag(v, 0, "RIFF"); v.setUint32(4, out.byteLength - 8, true);
  writeTag(v, 8, "WAVE");
  if (junk) {
    writeTag(v, 12, "JUNK"); v.setUint32(16, 4, true);
  }
  const fmt = 12 + junkBytes;
  writeTag(v, fmt, "fmt "); v.setUint32(fmt + 4, 16, true);
  v.setUint16(fmt + 8, 1, true);
  v.setUint16(fmt + 10, channels, true);
  v.setUint32(fmt + 12, sampleRate, true);
  v.setUint32(fmt + 16, sampleRate * channels * 2, true);
  v.setUint16(fmt + 20, channels * 2, true);
  v.setUint16(fmt + 22, 16, true);
  writeTag(v, fmt + 24, "data");
  v.setUint32(fmt + 28, dataBytes, true);
  const dataOffset = fmt + 32;
  for (let frame = 0; frame < frames; frame++) {
    for (let channel = 0; channel < channels; channel++) {
      const sample = channel ? 16384 : frame % 2 ? 32767 : -32768;
      v.setInt16(dataOffset + (frame * channels + channel) * 2, sample, true);
    }
  }
  return out;
}

test("PCM16 RIFF metadata handles optional chunks and stereo audio", async () => {
  const blob = new Blob([makeWav({ channels: 2, frames: 96000, junk: true })]);
  const info = await inspectPcm16Wav(blob);
  assert.equal(info.channels, 2);
  assert.equal(info.sampleRate, 8000);
  assert.equal(info.frames, 96000);
  assert.equal(info.duration, 12);
  assert.equal(info.dataOffset, 56);
});

test("bounded WAV reader avoids loading full original and selects late samples", async () => {
  class RecordingBlob extends Blob {
    ranges = [];
    slice(start, end, type) {
      this.ranges.push([start, end]);
      return super.slice(start, end, type);
    }
  }
  const blob = new RecordingBlob([makeWav({ channels: 2, frames: 80000 })]);
  const info = await inspectPcm16Wav(blob);
  const original = globalThis.AudioBuffer;
  globalThis.AudioBuffer = class {
    constructor({ length, numberOfChannels, sampleRate }) {
      this.length = length;
      this.numberOfChannels = numberOfChannels;
      this.sampleRate = sampleRate;
      this.channels = Array.from({ length: numberOfChannels }, () => new Float32Array(length));
    }
    getChannelData(i) { return this.channels[i]; }
  };
  try {
    const result = await readPcm16WavWindow(blob, info, 9.5, 0.25);
    assert.equal(result.actualStartSeconds, 9.5);
    assert.equal(result.audio.length, 2000);
    assert.equal(result.audio.getChannelData(0)[0], -1);
    assert.ok(Math.abs(result.audio.getChannelData(1)[0] - 0.5) < 0.0001);
    const maxRead = Math.max(...blob.ranges.map(([a,b]) => b-a));
    assert.equal(maxRead, 8000); // 0.25s × 8kHz × 2 channels × 2 bytes
    assert.ok(blob.size > maxRead * 40);
  } finally {
    if (original === undefined) delete globalThis.AudioBuffer;
    else globalThis.AudioBuffer = original;
  }
});

test("unsupported and broken WAV formats return null instead of bogus samples", async () => {
  assert.equal(await inspectPcm16Wav(new Blob(["not a wave file"])), null);
  const unsupported = makeWav({ frames: 4000 });
  new DataView(unsupported).setUint16(20, 3, true); // IEEE floating point
  assert.equal(await inspectPcm16Wav(new Blob([unsupported])), null);
  const broken = makeWav({ frames: 4000 });
  new DataView(broken).setUint32(40, 999999, true);
  assert.equal(await inspectPcm16Wav(new Blob([broken])), null);
});

test("invalid WAV preview bounds are rejected", async () => {
  const blob = new Blob([makeWav({ frames: 8000 })]);
  const info = await inspectPcm16Wav(blob);
  for (const [start, duration] of [[-1, 0.1], [0, 0], [0.8, 0.5], [NaN, 0.2], [0, Infinity]]) {
    await assert.rejects(() => readPcm16WavWindow(blob, info, start, duration), RangeError);
  }
});
