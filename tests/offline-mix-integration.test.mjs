import assert from "node:assert/strict";
import test from "node:test";
import { mixNasheedTakes } from "../src/lib/mastering.ts";
import { defaultVocalTake } from "../src/lib/vocal-takes.ts";

function audioBuffer(samples, sampleRate = 44100) {
  return {
    numberOfChannels: 1, length: samples.length, sampleRate,
    duration: samples.length / sampleRate,
    getChannelData: () => samples,
  };
}
const sourceSamples = Float32Array.from({ length: 4410 }, () => 0.5);
const sourceAudio = audioBuffer(sourceSamples);

class FakeAudioContext {
  async decodeAudioData() { return sourceAudio; }
  async close() {}
}
class FakeOfflineAudioContext {
  static last;
  constructor(channels, length, sampleRate) {
    this.length = length;
    this.sampleRate = sampleRate;
    this.sources = [];
    this.destination = {};
    FakeOfflineAudioContext.last = this;
  }
  createBufferSource() {
    const ctx = this;
    const node = {
      buffer: null,
      connect(next) { this.next = next; return next; },
      start(when, skip = 0, duration) {
        this.when = when;
        this.skip = skip;
        this.duration = duration ?? this.buffer.duration;
        ctx.sources.push(this);
      },
      stop(when) { this.stopAt = when; },
    };
    return node;
  }
  createGain() {
    const param = {
      value: 1, events: [],
      setValueAtTime(value, time) { this.events.push({ value, time, type: "set" }); },
      linearRampToValueAtTime(value, time) { this.events.push({ value, time, type: "ramp" }); },
    };
    return { gain: param, connect(next) { this.next = next; return next; } };
  }
  createStereoPanner() {
    return { pan: { value: 0 }, connect(next) { this.next = next; return next; } };
  }
  async startRendering() {
    const out = new Float32Array(this.length);
    for (const source of this.sources) {
      const gain = source.next.gain;
      const events = gain.events;
      const begin = Math.round(source.when * this.sampleRate);
      const offset = Math.round(source.skip * this.sampleRate);
      const frames = source.loop
        ? Math.max(0, Math.round((source.stopAt ?? out.length / this.sampleRate) * this.sampleRate) - begin)
        : Math.round(source.duration * this.sampleRate);
      for (let j = 0; j < frames && begin + j < out.length; j++) {
        const t = (begin + j) / this.sampleRate;
        let level = events.length ? events[0].value : gain.value;
        for (let i = 1; i < events.length; i++) {
          const previous = events[i - 1];
          const current = events[i];
          if (t < current.time) {
            if (current.type === "ramp" && current.time > previous.time) {
              const fraction = Math.max(0, (t - previous.time) / (current.time - previous.time));
              level = previous.value + fraction * (current.value - previous.value);
            }
            break;
          }
          level = current.value;
        }
        const sourceFrame = source.loop
          ? (offset + j) % source.buffer.length
          : offset + j;
        out[begin + j] += (source.buffer.getChannelData(0)[sourceFrame] ?? 0) * level;
      }
    }
    return {
      numberOfChannels: 2, length: out.length, sampleRate: this.sampleRate,
      getChannelData: () => out,
    };
  }
}

function pcm(blob) {
  return blob.arrayBuffer().then(data => {
    const view = new DataView(data);
    return Array.from({ length: view.getUint32(40, true) / 4 }, (_, i) => view.getInt16(44 + i * 4, true) / 32768);
  });
}
function peak(samples, from, to) {
  return Math.max(...samples.slice(Math.round(from * 44100), Math.round(to * 44100)).map(Math.abs));
}

test("offline multitrack export contains silence in clip gaps, voice in clips and fade transitions", async () => {
  const previousAudio = globalThis.AudioContext;
  const previousOffline = globalThis.OfflineAudioContext;
  globalThis.AudioContext = FakeAudioContext;
  globalThis.OfflineAudioContext = FakeOfflineAudioContext;
  try {
    const take = defaultVocalTake(new Blob([new Uint8Array([1])]), 0, "lead");
    take.segments = [
      { id: "one", sourceStartMs: 0, durationMs: 40, timelineStartMs: 0, fadeInMs: 5, fadeOutMs: 5 },
      { id: "two", sourceStartMs: 50, durationMs: 40, timelineStartMs: 70, fadeInMs: 5, fadeOutMs: 5 },
    ];
    const wav = await mixNasheedTakes([take]);
    const samples = await pcm(wav);
    assert.equal(wav.type, "audio/wav");
    assert.equal(FakeOfflineAudioContext.last.sources.length, 2);
    assert.ok(peak(samples, 0.01, 0.02) > 0.3, "first clip is audible");
    assert.equal(peak(samples, 0.045, 0.065), 0, "gap must be silent");
    assert.ok(peak(samples, 0.08, 0.09) > 0.3, "second clip is audible");
    assert.ok(Math.abs(samples[0]) < 0.001, "fade in starts at silence");
    assert.ok(Math.abs(samples[Math.round(0.039 * 44100)]) < 0.15, "fade out lowers final samples");
  } finally {
    globalThis.AudioContext = previousAudio;
    globalThis.OfflineAudioContext = previousOffline;
  }
});

test("offline export advances a clip across timeline zero without moving later clips", async () => {
  const previousAudio = globalThis.AudioContext;
  const previousOffline = globalThis.OfflineAudioContext;
  globalThis.AudioContext = FakeAudioContext;
  globalThis.OfflineAudioContext = FakeOfflineAudioContext;
  try {
    const take = defaultVocalTake(new Blob([new Uint8Array([1])]), 0, "lead");
    take.offsetMs = -20;
    take.segments = [
      { id: "a", sourceStartMs: 0, durationMs: 50, timelineStartMs: 0 },
      { id: "b", sourceStartMs: 50, durationMs: 40, timelineStartMs: 60 },
    ];
    const wav = await mixNasheedTakes([take]);
    const samples = await pcm(wav);
    assert.deepEqual(FakeOfflineAudioContext.last.sources.map(s => [s.when, s.skip, s.duration]), [
      [0, 0.02, 0.03], [0.04, 0.05, 0.04],
    ]);
    assert.equal(peak(samples, 0.032, 0.038), 0);
    assert.ok(peak(samples, 0.05, 0.07) > 0.3);
  } finally {
    globalThis.AudioContext = previousAudio;
    globalThis.OfflineAudioContext = previousOffline;
  }
});

test("silent and entirely clipped tracks do not reduce the audible lead's headroom", async () => {
  const previousAudio = globalThis.AudioContext;
  const previousOffline = globalThis.OfflineAudioContext;
  globalThis.AudioContext = FakeAudioContext;
  globalThis.OfflineAudioContext = FakeOfflineAudioContext;
  try {
    const lead = defaultVocalTake(new Blob([new Uint8Array([1])]), 0, "lead");
    const silent = defaultVocalTake(new Blob([new Uint8Array([2])]), 1, "chorus");
    silent.segments = [];
    const clipped = defaultVocalTake(new Blob([new Uint8Array([3])]), 2, "chorus");
    clipped.offsetMs = -100;
    clipped.segments = [{ id: "clipped", sourceStartMs: 0, durationMs: 40, timelineStartMs: 0 }];
    const reference = await pcm(await mixNasheedTakes([lead]));
    const withSilent = await pcm(await mixNasheedTakes([lead, silent, clipped]));
    assert.deepEqual(withSilent, reference);
    assert.equal(FakeOfflineAudioContext.last.sources.length, 1);
  } finally {
    globalThis.AudioContext = previousAudio;
    globalThis.OfflineAudioContext = previousOffline;
  }
});

test("muted chorus and fully muted project are handled without phantom audio", async () => {
  const previousAudio = globalThis.AudioContext;
  const previousOffline = globalThis.OfflineAudioContext;
  globalThis.AudioContext = FakeAudioContext;
  globalThis.OfflineAudioContext = FakeOfflineAudioContext;
  try {
    const lead = defaultVocalTake(new Blob([new Uint8Array([1])]), 0, "lead");
    const chorus = defaultVocalTake(new Blob([new Uint8Array([2])]), 1, "chorus");
    chorus.muted = true;
    const reference = await pcm(await mixNasheedTakes([lead]));
    const mixed = await pcm(await mixNasheedTakes([lead, chorus]));
    assert.deepEqual(mixed, reference);
    lead.muted = true;
    await assert.rejects(mixNasheedTakes([lead, chorus]), /مسموع/);
  } finally {
    globalThis.AudioContext = previousAudio;
    globalThis.OfflineAudioContext = previousOffline;
  }
});

test("three simultaneous loud voices export below PCM peak ceiling without flattening the chorus", async () => {
  const previousAudio = globalThis.AudioContext;
  const previousOffline = globalThis.OfflineAudioContext;
  globalThis.AudioContext = FakeAudioContext;
  globalThis.OfflineAudioContext = FakeOfflineAudioContext;
  try {
    const takes = Array.from({ length: 3 }, (_, i) => {
      const take = defaultVocalTake(new Blob([new Uint8Array([i + 1])]), i, String(i));
      take.gain = 1.5;
      take.pan = 0;
      return take;
    });
    const wav = await mixNasheedTakes(takes);
    const samples = await pcm(wav);
    assert.equal(FakeOfflineAudioContext.last.sources.length, 3);
    assert.ok(peak(samples, 0.02, 0.06) > 0.9, "loud chorus should remain present");
    assert.ok(peak(samples, 0.02, 0.06) <= 0.9801, "peak must stay below the mix ceiling");
    assert.ok(samples[0] === 0, "faded-in chorus starts silent");
    assert.ok(samples[Math.round(0.004 * 44100)] > 0.2, "fade-in retains a rising envelope");
    assert.ok(samples[Math.round(0.099 * 44100)] < samples[Math.round(0.05 * 44100)], "fade-out is retained");
  } finally {
    globalThis.AudioContext = previousAudio;
    globalThis.OfflineAudioContext = previousOffline;
  }
});

test("backing alignment rejects out-of-range values before fetching or decoding", async () => {
  const lead = defaultVocalTake(new Blob([new Uint8Array([1])]), 0, "lead");
  for (const invalid of [2001, -2001, Infinity, NaN]) {
    await assert.rejects(mixNasheedTakes([lead], undefined, 0.38, invalid), RangeError);
  }
});

test("accompaniment is fetched and scheduled once with delayed alignment and correct level", async () => {
  const oldAudio = globalThis.AudioContext;
  const oldOffline = globalThis.OfflineAudioContext;
  const oldFetch = globalThis.fetch;
  globalThis.AudioContext = FakeAudioContext;
  globalThis.OfflineAudioContext = FakeOfflineAudioContext;
  let fetchCount = 0;
  globalThis.fetch = async () => {
    fetchCount++;
    return { ok: true, blob: async () => new Blob([new Uint8Array([9])]) };
  };
  try {
    const lead = defaultVocalTake(new Blob([new Uint8Array([1])]), 0, "lead");
    const chorus = defaultVocalTake(new Blob([new Uint8Array([2])]), 1, "chorus");
    await mixNasheedTakes([lead, chorus], "https://example.invalid/backing.wav", 0.25, 20);
    const sources = FakeOfflineAudioContext.last.sources;
    assert.equal(fetchCount, 1);
    assert.equal(sources.length, 3, "two vocals and one backing source");
    const backing = sources[2];
    assert.equal(backing.loop, true);
    assert.equal(backing.when, 0.02);
    assert.equal(backing.skip, 0);
    assert.ok(Math.abs(backing.next.gain.value - 0.25 * (0.82 / Math.sqrt(2.6))) < 1e-9);
  } finally {
    globalThis.AudioContext = oldAudio;
    globalThis.OfflineAudioContext = oldOffline;
    globalThis.fetch = oldFetch;
  }
});

test("negative accompaniment alignment wraps within the backing clip", async () => {
  const oldAudio = globalThis.AudioContext;
  const oldOffline = globalThis.OfflineAudioContext;
  const oldFetch = globalThis.fetch;
  globalThis.AudioContext = FakeAudioContext;
  globalThis.OfflineAudioContext = FakeOfflineAudioContext;
  globalThis.fetch = async () => ({ ok: true, blob: async () => new Blob([new Uint8Array([9])]) });
  try {
    const lead = defaultVocalTake(new Blob([new Uint8Array([1])]), 0, "lead");
    await mixNasheedTakes([lead], "https://example.invalid/backing.wav", 0.3, -150);
    const backing = FakeOfflineAudioContext.last.sources.at(-1);
    assert.equal(backing.loop, true);
    assert.equal(backing.when, 0);
    assert.ok(Math.abs(backing.skip - 0.05) < 1e-9);
  } finally {
    globalThis.AudioContext = oldAudio;
    globalThis.OfflineAudioContext = oldOffline;
    globalThis.fetch = oldFetch;
  }
});

test("failed backing download stops export rather than silently omitting accompaniment", async () => {
  const oldAudio = globalThis.AudioContext;
  const oldFetch = globalThis.fetch;
  globalThis.AudioContext = FakeAudioContext;
  globalThis.fetch = async () => ({ ok: false, status: 404 });
  try {
    const lead = defaultVocalTake(new Blob([new Uint8Array([1])]), 0, "lead");
    await assert.rejects(mixNasheedTakes([lead], "https://example.invalid/missing.wav"), /المصاحبة/);
  } finally {
    globalThis.AudioContext = oldAudio;
    globalThis.fetch = oldFetch;
  }
});

test("backing loops across the full vocal timeline and remains audible after its first cycle", async () => {
  const oldAudio = globalThis.AudioContext;
  const oldOffline = globalThis.OfflineAudioContext;
  const oldFetch = globalThis.fetch;
  globalThis.AudioContext = FakeAudioContext;
  globalThis.OfflineAudioContext = FakeOfflineAudioContext;
  globalThis.fetch = async () => ({ ok: true, blob: async () => new Blob([new Uint8Array([9])]) });
  try {
    const lead = defaultVocalTake(new Blob([new Uint8Array([1])]), 0, "lead");
    lead.segments = [{ id: "late", sourceStartMs: 0, durationMs: 80, timelineStartMs: 140 }];
    const withoutBacking = await pcm(await mixNasheedTakes([lead]));
    const withBacking = await pcm(await mixNasheedTakes([lead], "https://example.invalid/backing.wav", 0.4));
    const backing = FakeOfflineAudioContext.last.sources.at(-1);
    assert.equal(backing.loop, true);
    assert.ok(Math.abs(backing.stopAt - 0.22) < 1e-9);
    assert.equal(withoutBacking[Math.round(0.12 * 44100)], 0, "vocal is silent before the late clip");
    assert.ok(withBacking[Math.round(0.12 * 44100)] > 0.05, "backing continues into its second loop");
    assert.ok(withBacking[Math.round(0.205 * 44100)] > 0.05, "backing continues into its third loop");
    assert.ok(withBacking[Math.round(0.16 * 44100)] > 0.1, "vocal and backing overlap");
  } finally {
    globalThis.AudioContext = oldAudio;
    globalThis.OfflineAudioContext = oldOffline;
    globalThis.fetch = oldFetch;
  }
});

test("zero accompaniment gain does not insert backing or attenuate lead", async () => {
  const oldAudio = globalThis.AudioContext;
  const oldOffline = globalThis.OfflineAudioContext;
  const oldFetch = globalThis.fetch;
  globalThis.AudioContext = FakeAudioContext;
  globalThis.OfflineAudioContext = FakeOfflineAudioContext;
  let calls = 0;
  globalThis.fetch = async () => { calls++; return { ok: true, blob: async () => new Blob([new Uint8Array([9])]) }; };
  try {
    const lead = defaultVocalTake(new Blob([new Uint8Array([1])]), 0, "lead");
    const reference = await pcm(await mixNasheedTakes([lead]));
    const mutedBacking = await pcm(await mixNasheedTakes([lead], "https://example.invalid/backing.wav", 0));
    assert.deepEqual(mutedBacking, reference);
    assert.equal(FakeOfflineAudioContext.last.sources.length, 1);
    assert.equal(calls, 0, "muted backing must not trigger a network request");
  } finally {
    globalThis.AudioContext = oldAudio;
    globalThis.OfflineAudioContext = oldOffline;
    globalThis.fetch = oldFetch;
  }
});
