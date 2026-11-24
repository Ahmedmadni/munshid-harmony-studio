import test from "node:test";
import assert from "node:assert/strict";
import {
  inspectPcmWav, inspectPcm16Wav, readPcmWavWindow,
} from "../src/lib/pcm16-wav-preview.ts";

function ascii(view, offset, string) {
  for (let index = 0; index < string.length; index++) view.setUint8(offset + index, string.charCodeAt(index));
}

function fixture({ format = "pcm24", channels = 1, extensible = false, frames = 16000 } = {}) {
  const bits = format === "pcm16" ? 16 : format === "pcm24" ? 24 : 32;
  const blockAlign = channels * bits / 8;
  const fmtSize = extensible ? 40 : 16;
  const dataHeader = 20 + fmtSize;
  const dataOffset = dataHeader + 8;
  const bytes = new ArrayBuffer(dataOffset + frames * blockAlign);
  const view = new DataView(bytes);
  ascii(view, 0, "RIFF"); view.setUint32(4, bytes.byteLength - 8, true); ascii(view, 8, "WAVE");
  ascii(view, 12, "fmt "); view.setUint32(16, fmtSize, true);
  const encoding = format === "float32" ? 3 : 1;
  view.setUint16(20, extensible ? 0xfffe : encoding, true);
  view.setUint16(22, channels, true);
  view.setUint32(24, 8000, true);
  view.setUint32(28, 8000 * blockAlign, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, bits, true);
  if (extensible) {
    view.setUint16(36, 22, true);
    view.setUint16(38, bits, true);
    view.setUint32(40, channels === 2 ? 3 : 4, true);
    view.setUint32(44, encoding, true);
    const tail = [0, 0, 16, 0, 128, 0, 0, 170, 0, 56, 155, 113];
    for (let i = 0; i < tail.length; i++) view.setUint8(48 + i, tail[i]);
  }
  ascii(view, dataHeader, "data");
  view.setUint32(dataHeader + 4, frames * blockAlign, true);
  for (let frame = 0; frame < frames; frame++) {
    for (let channel = 0; channel < channels; channel++) {
      const index = dataOffset + frame * blockAlign + channel * bits / 8;
      const normalized = channel === 1 ? 0.25 : frame % 2 ? 0.5 : -1;
      if (format === "pcm16") view.setInt16(index, Math.round(normalized * 32768), true);
      else if (format === "pcm24") {
        const value = Math.round(normalized * 8388608);
        view.setUint8(index, value & 255);
        view.setUint8(index + 1, (value >> 8) & 255);
        view.setUint8(index + 2, (value >> 16) & 255);
      } else if (format === "pcm32") {
        view.setInt32(index, Math.round(normalized * 2147483648), true);
      } else {
        view.setFloat32(index, normalized, true);
      }
    }
  }
  return { bytes, dataOffset };
}

async function withAudioBuffer(callback) {
  const previous = globalThis.AudioBuffer;
  globalThis.AudioBuffer = class {
    constructor({ length, numberOfChannels, sampleRate }) {
      this.length = length;
      this.numberOfChannels = numberOfChannels;
      this.sampleRate = sampleRate;
      this.channels = Array.from({ length: numberOfChannels }, () => new Float32Array(length));
    }
    getChannelData(index) { return this.channels[index]; }
  };
  try { return await callback(); }
  finally {
    if (previous === undefined) delete globalThis.AudioBuffer;
    else globalThis.AudioBuffer = previous;
  }
}

for (const format of ["pcm16", "pcm24", "pcm32", "float32"]) {
  test(`${format} studio audio reads a small, correctly scaled sample window`, async () => {
    const { bytes, dataOffset } = fixture({ format, channels: 2 });
    const reads = [];
    class MonitoredBlob extends Blob {
      slice(start, end, type) {
        reads.push([start, end]);
        return super.slice(start, end, type);
      }
    }
    const blob = new MonitoredBlob([bytes]);
    const info = await inspectPcmWav(blob);
    assert.equal(info.format, format);
    assert.equal(info.channels, 2);
    assert.equal(info.duration, 2);
    assert.equal(info.dataOffset, dataOffset);
    if (format !== "pcm16") assert.equal(await inspectPcm16Wav(blob), null);
    await withAudioBuffer(async () => {
      const { audio, actualStartSeconds } = await readPcmWavWindow(blob, info, 1.5, 0.1);
      assert.equal(actualStartSeconds, 1.5);
      assert.equal(audio.length, 800);
      assert.equal(audio.getChannelData(0)[0], -1);
      assert.ok(Math.abs(audio.getChannelData(0)[1] - 0.5) < 0.0001);
      assert.ok(Math.abs(audio.getChannelData(1)[0] - 0.25) < 0.0001);
    });
    const windowBytes = 800 * info.blockAlign;
    assert.ok(reads.every(([a,b]) => b - a <= windowBytes));
    assert.ok(blob.size >= windowBytes * 15);
  });
}

test("WAVE_FORMAT_EXTENSIBLE canonical PCM24 and float32 GUIDs are accepted", async () => {
  for (const format of ["pcm24", "float32"]) {
    const { bytes } = fixture({ format, extensible: true });
    const info = await inspectPcmWav(new Blob([bytes]));
    assert.equal(info.format, format);
    await withAudioBuffer(async () => {
      const { audio } = await readPcmWavWindow(new Blob([bytes]), info, 0, 0.1);
      assert.equal(audio.getChannelData(0)[0], -1);
    });
  }
});

test("noncanonical extensible formats and mismatched block align are rejected", async () => {
  const { bytes } = fixture({ extensible: true });
  const alteredGuid = bytes.slice(0);
  new DataView(alteredGuid).setUint8(55, 0);
  assert.equal(await inspectPcmWav(new Blob([alteredGuid])), null);
  const alteredValidBits = bytes.slice(0);
  new DataView(alteredValidBits).setUint16(38, 16, true);
  assert.equal(await inspectPcmWav(new Blob([alteredValidBits])), null);
  const alteredAlign = bytes.slice(0);
  new DataView(alteredAlign).setUint16(32, 99, true);
  assert.equal(await inspectPcmWav(new Blob([alteredAlign])), null);
});

test("invalid IEEE float samples are safely sanitized and clipped", async () => {
  const { bytes, dataOffset } = fixture({ format: "float32" });
  const view = new DataView(bytes);
  view.setFloat32(dataOffset, Infinity, true);
  view.setFloat32(dataOffset + 4, NaN, true);
  view.setFloat32(dataOffset + 8, 3, true);
  view.setFloat32(dataOffset + 12, -3, true);
  const blob = new Blob([bytes]);
  const info = await inspectPcmWav(blob);
  await withAudioBuffer(async () => {
    const { audio } = await readPcmWavWindow(blob, info, 0, 0.1);
    const out = audio.getChannelData(0);
    assert.deepEqual(Array.from(out.slice(0, 4)), [0, 0, 1, -1]);
  });
});
