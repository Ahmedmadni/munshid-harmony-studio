import test from "node:test";
import assert from "node:assert/strict";
import { defaultVocalTake } from "../src/lib/vocal-takes.ts";
import { mixNasheedTakes, mixAndMasterNasheedTakes } from "../src/lib/mastering.ts";

function createAudioBuffer(frames = 4410, sampleRate = 44100, channels = 1) {
  const data = Array.from({ length: channels }, () => Float32Array.from({ length: frames }, () => 0.25));
  return {
    length: frames,
    sampleRate,
    duration: frames / sampleRate,
    numberOfChannels: channels,
    getChannelData(channel) { return data[channel]; },
  };
}

function fakeAudioNodes() {
  let decoded = 0;
  let offlineRenders = 0;
  let liveContexts = 0;
  const oldAudioContext = globalThis.AudioContext;
  const oldOfflineContext = globalThis.OfflineAudioContext;
  function node() {
    return {
      connect(destination) { return destination; },
      frequency: { value: 0 }, gain: {
        value: 1,
        setValueAtTime() {}, linearRampToValueAtTime() {},
      },
      Q: { value: 0 }, threshold: { value: 0 },
      knee: { value: 0 }, ratio: { value: 0 },
      attack: { value: 0 }, release: { value: 0 },
      pan: { value: 0 },
      start() {}, stop() {},
    };
  }
  globalThis.AudioContext = class {
    constructor() { liveContexts++; }
    async decodeAudioData(bytes) {
      decoded++;
      assert.ok(bytes.byteLength > 0);
      return createAudioBuffer();
    }
    async close() {}
  };
  globalThis.OfflineAudioContext = class {
    constructor(channels, length, sampleRate) {
      this.numberOfChannels = channels;
      this.length = length;
      this.sampleRate = sampleRate;
      this.destination = node();
    }
    createBufferSource() { return node(); }
    createBiquadFilter() { return node(); }
    createDynamicsCompressor() { return node(); }
    createStereoPanner() { return node(); }
    createGain() { return node(); }
    async startRendering() {
      offlineRenders++;
      return createAudioBuffer(this.length, this.sampleRate, this.numberOfChannels);
    }
  };
  return {
    stats: () => ({ decoded, offlineRenders, liveContexts }),
    restore() {
      if (oldAudioContext === undefined) delete globalThis.AudioContext;
      else globalThis.AudioContext = oldAudioContext;
      if (oldOfflineContext === undefined) delete globalThis.OfflineAudioContext;
      else globalThis.OfflineAudioContext = oldOfflineContext;
    },
  };
}

test("direct final mastering decodes original take once, avoiding intermediate WAV decode", async () => {
  const mock = fakeAudioNodes();
  try {
    const take = defaultVocalTake(new Blob(["source-recording"]), 0, "lead");
    const output = await mixAndMasterNasheedTakes([take], "clear");
    const { decoded, offlineRenders, liveContexts } = mock.stats();
    assert.equal(decoded, 1, "source take should be decoded once");
    assert.equal(liveContexts, 1, "no second AudioContext for intermediate mix WAV");
    assert.equal(offlineRenders, 2, "mix and master each render offline once");
    assert.equal(output.type, "audio/wav");
    assert.equal(output.size, 44 + 4410 * 2 * 2);
    const view = new DataView(await output.arrayBuffer());
    assert.equal(view.getUint16(20, true), 1);
    assert.equal(view.getUint16(22, true), 2);
    assert.equal(view.getUint32(24, true), 44100);
    assert.ok(view.getInt16(44, true) > 0);
  } finally {
    mock.restore();
  }
});

test("unmastered standalone mix stays available for guide and solo previews", async () => {
  const mock = fakeAudioNodes();
  try {
    const take = defaultVocalTake(new Blob(["a-guide-take"]), 0, "lead");
    const output = await mixNasheedTakes([take], undefined, 0, 0, undefined, 20);
    assert.equal(output.type, "audio/wav");
    assert.equal(mock.stats().decoded, 1);
    assert.equal(mock.stats().offlineRenders, 1);
  } finally {
    mock.restore();
  }
});
