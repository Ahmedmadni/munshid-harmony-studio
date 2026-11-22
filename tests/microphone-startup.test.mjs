import assert from "node:assert/strict";
import test from "node:test";
import { createVocalChain } from "../src/lib/audio-engine.ts";

const effects = {
  reverb: 0, delay: 0, compression: 0, chorus: 0,
  distortion: 0, highPass: 80, lowPass: 12000,
};

test("microphone track is released when AudioContext constructor fails", async () => {
  const oldNavigator = globalThis.navigator;
  const oldAudio = globalThis.AudioContext;
  let stopped = 0;
  Object.defineProperty(globalThis, "navigator", {
    configurable: true,
    value: { mediaDevices: { getUserMedia: async () => ({ getTracks: () => [{ stop: () => stopped++ }] }) } },
  });
  globalThis.AudioContext = class { constructor() { throw new Error("audio context unavailable"); } };
  try {
    await assert.rejects(createVocalChain(effects), /audio context unavailable/);
    assert.equal(stopped, 1);
  } finally {
    if (oldNavigator === undefined) delete globalThis.navigator;
    else Object.defineProperty(globalThis, "navigator", { configurable: true, value: oldNavigator });
    globalThis.AudioContext = oldAudio;
  }
});

test("microphone and AudioContext are released when audio resume fails", async () => {
  const oldNavigator = globalThis.navigator;
  const oldAudio = globalThis.AudioContext;
  let stopped = 0;
  let closed = 0;
  Object.defineProperty(globalThis, "navigator", {
    configurable: true,
    value: { mediaDevices: { getUserMedia: async () => ({ getTracks: () => [{ stop: () => stopped++ }] }) } },
  });
  globalThis.AudioContext = class {
    async resume() { throw new Error("audio resume rejected"); }
    async close() { closed++; }
  };
  try {
    await assert.rejects(createVocalChain(effects), /audio resume rejected/);
    assert.equal(stopped, 1);
    await Promise.resolve();
    assert.equal(closed, 1);
  } finally {
    if (oldNavigator === undefined) delete globalThis.navigator;
    else Object.defineProperty(globalThis, "navigator", { configurable: true, value: oldNavigator });
    globalThis.AudioContext = oldAudio;
  }
});
