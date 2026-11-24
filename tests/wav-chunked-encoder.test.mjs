import test from "node:test";
import assert from "node:assert/strict";
import { encodeWav, WAV_ENCODE_CHUNK_FRAMES } from "../src/lib/wav-encoder.ts";

function makeAudio(channels, sampleRate = 44100) {
  return {
    length: channels[0].length,
    numberOfChannels: channels.length,
    sampleRate,
    getChannelData(channel) { return channels[channel]; },
  };
}

// Golden reference: byte-for-byte behavior of the previous monolithic encoder.
function referenceWav(audio) {
  const { length, numberOfChannels, sampleRate } = audio;
  const wav = new ArrayBuffer(44 + length * numberOfChannels * 2);
  const v = new DataView(wav);
  function tag(at, str) {
    for (let i = 0; i < str.length; i++) v.setUint8(at + i, str.charCodeAt(i));
  }
  tag(0, "RIFF");
  v.setUint32(4, wav.byteLength - 8, true);
  tag(8, "WAVE"); tag(12, "fmt ");
  v.setUint32(16, 16, true);
  v.setUint16(20, 1, true);
  v.setUint16(22, numberOfChannels, true);
  v.setUint32(24, sampleRate, true);
  v.setUint32(28, sampleRate * numberOfChannels * 2, true);
  v.setUint16(32, numberOfChannels * 2, true);
  v.setUint16(34, 16, true);
  tag(36, "data");
  v.setUint32(40, length * numberOfChannels * 2, true);
  for (let frame = 0; frame < length; frame++) {
    for (let channel = 0; channel < numberOfChannels; channel++) {
      const value = audio.getChannelData(channel)[frame];
      const safe = Number.isFinite(value) ? Math.max(-1, Math.min(1, value)) : 0;
      v.setInt16(44 + (frame * numberOfChannels + channel) * 2,
        Math.round(safe < 0 ? safe * 32768 : safe * 32767), true);
    }
  }
  return new Uint8Array(wav);
}

for (const channels of [1, 2]) {
  for (const frames of [1, WAV_ENCODE_CHUNK_FRAMES - 1, WAV_ENCODE_CHUNK_FRAMES,
    WAV_ENCODE_CHUNK_FRAMES + 1, WAV_ENCODE_CHUNK_FRAMES * 2 + 173]) {
    test(`chunked WAV remains byte-identical: ${channels} channel(s), ${frames} frames`, async () => {
      const input = Array.from({ length: channels }, (_, channel) => {
        const data = new Float32Array(frames);
        for (let i = 0; i < frames; i++) {
          data[i] = Math.sin((i + channel * 7) / 67) * 1.4;
        }
        if (frames > 6) {
          data[0] = -1;
          data[1] = 1;
          data[2] = NaN;
          data[3] = Infinity;
          data[4] = -Infinity;
          data[5] = -0.25;
        }
        return data;
      });
      const audio = makeAudio(input, channels === 1 ? 48000 : 44100);
      const output = encodeWav(audio);
      assert.equal(output.type, "audio/wav");
      assert.equal(output.size, 44 + frames * channels * 2);
      assert.deepEqual(new Uint8Array(await output.arrayBuffer()), referenceWav(audio));
    });
  }
}

test("encoder allocates bounded parts, never a single output-sized input buffer", async () => {
  const frames = WAV_ENCODE_CHUNK_FRAMES * 3 + 9;
  const input = makeAudio([new Float32Array(frames), new Float32Array(frames)]);
  const OriginalBlob = globalThis.Blob;
  const seen = [];
  class InspectBlob extends OriginalBlob {
    constructor(parts, options) {
      seen.push(parts.map(part => part.byteLength ?? part.length ?? 0));
      super(parts, options);
    }
  }
  globalThis.Blob = InspectBlob;
  try {
    const output = encodeWav(input);
    assert.equal(output.size, 44 + frames * 4);
    assert.equal(seen.length, 1);
    assert.equal(seen[0].length, 5); // header + 4 PCM chunks
    assert.equal(seen[0][0], 44);
    assert.ok(seen[0].slice(1).every(bytes => bytes <= WAV_ENCODE_CHUNK_FRAMES * 4));
    assert.equal(seen[0].reduce((sum, bytes) => sum + bytes, 0), output.size);
  } finally {
    globalThis.Blob = OriginalBlob;
  }
});

test("invalid format or channel length still throws before allocating chunks", () => {
  const input = makeAudio([new Float32Array(1), new Float32Array(0)]);
  assert.throws(() => encodeWav(input), RangeError);
  assert.throws(() => encodeWav({ ...input, numberOfChannels: 3 }), RangeError);
  assert.throws(() => encodeWav({ ...input, sampleRate: Infinity }), RangeError);
});
