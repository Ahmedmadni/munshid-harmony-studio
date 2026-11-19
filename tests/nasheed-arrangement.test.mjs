import assert from "node:assert/strict";
import test from "node:test";
import {
  arrangementBarAtTime,
  buildArrangementPlan,
  canSoundAtBeat,
  MAX_ARRANGEMENT_SECONDS,
} from "../src/lib/nasheed-arrangement.ts";
import {
  newNasheedProject,
  buildSectionCues,
} from "../src/lib/nasheed-project.ts";
import { generateMelody, synthesizeInstrumental } from "../src/lib/instrumental.ts";

const makeProject = () => ({
  version: 1,
  title: "توزيع إنشاد تجريبي",
  sections: [
    { id: "i", type: "intro", label: "مقدمة", lyrics: "", bars: 1 },
    { id: "v", type: "verse", label: "بيت", lyrics: "نص القصيدة", bars: 2 },
    { id: "p", type: "pause", label: "وقفة", lyrics: "", bars: 1 },
    { id: "r", type: "refrain", label: "مذهب", lyrics: "مذهب", bars: 1 },
    { id: "o", type: "outro", label: "ختام", lyrics: "", bars: 1 },
  ],
});

async function samplesOf(url) {
  try {
    const response = await fetch(url);
    assert.equal(response.status, 200);
    const wav = await response.arrayBuffer();
    const view = new DataView(wav);
    assert.equal(new TextDecoder().decode(new Uint8Array(wav, 0, 4)), "RIFF");
    const rate = view.getUint32(24, true);
    const length = view.getUint32(40, true) / 2;
    const pcm = new Int16Array(length);
    for (let i = 0; i < length; i++) pcm[i] = view.getInt16(44 + i * 2, true);
    return { rate, samples: pcm };
  } finally {
    URL.revokeObjectURL(url);
  }
}

function rms(pcm, start, end) {
  let sum = 0, count = 0;
  for (let i = start; i < end; i++) { sum += pcm[i] * pcm[i]; count++; }
  return Math.sqrt(sum / Math.max(1, count));
}

test("bar plan exactly matches lyric editor clock in 4/4 and preserves pause duration", () => {
  const project = makeProject();
  const plan = buildArrangementPlan(project, 120);
  assert.equal(plan.bars.length, 6);
  assert.equal(plan.durationSeconds, 12);
  assert.equal(plan.durationSeconds, buildSectionCues(project, 120).at(-1).endSeconds);
  assert.equal(plan.bars[0].type, "intro");
  assert.equal(plan.bars[1].type, "verse");
  assert.equal(plan.bars[3].type, "pause");
  assert.equal(plan.bars[4].type, "refrain");
  assert.equal(plan.bars[5].type, "outro");
  assert.equal(plan.bars[3].melodyGain, 0);
  assert.equal(plan.bars[3].percussionGain, 0);
  assert.equal(plan.bars[1].breathBeats, 0.75);
  assert.equal(plan.bars[2].breathBeats, 0);
  assert.equal(canSoundAtBeat(plan.bars[1], 3.75), false);
  assert.equal(canSoundAtBeat(plan.bars[2], 3.75), true);
  assert.equal(arrangementBarAtTime(plan, 6.5)?.type, "pause");
  assert.equal(arrangementBarAtTime(plan, 12), null);
});

test("too-long or empty arrangements fail predictably instead of allocating huge audio", () => {
  const empty = { version: 1, title: "فارغ", sections: [] };
  assert.throws(() => buildArrangementPlan(empty, 80), RangeError);
  const long = newNasheedProject();
  long.sections = Array.from({ length: 20 }, (_, i) => ({
    id: String(i), label: "مقطع", type: "verse", bars: 32, lyrics: "",
  }));
  assert.throws(() => buildArrangementPlan(long, 80), RangeError);
  assert.equal(MAX_ARRANGEMENT_SECONDS, 180);
});

test("section cadences resolve to tonic on boundaries, not only every fourth bar", () => {
  const notes = generateMelody("بياتي", 8, 6, { cadenceBars: [0, 2, 3, 4] });
  for (const bar of [0, 2, 3, 4, 5]) {
    const phrase = notes.filter((n) => n.bar === bar);
    assert.equal(phrase.at(-1).degree, 0);
  }
});

test("arranged audio follows sections and gives a genuinely silent pause", async () => {
  const project = makeProject();
  const url = synthesizeInstrumental({
    maqam: "بياتي",
    bpm: 120,
    duration: 30, // ignored in favor of 12-second arrangement duration
    instruments: ["nay"],
    percussion: false,
    seed: 42,
    arrangement: project,
  });
  const { rate, samples } = await samplesOf(url);
  assert.equal(rate, 32000);
  assert.equal(samples.length, 12 * rate);
  assert.ok(rms(samples, rate * 2, rate * 4) > 2);
  assert.equal(rms(samples, rate * 6, rate * 8), 0);
  assert.ok(rms(samples, rate * 8, rate * 10) > 2);
  assert.equal(samples.at(-1), 0);
});

test("def-only mode contains real percussion without any synthesised tonal instrument", async () => {
  const project = makeProject();
  const input = { maqam: "حجاز", bpm: 120, duration: 12, percussion: true,
    instruments: [], renderMode: "def-only", seed: 4, rhythm: "inshad",
    arrangement: project };
  const a = await samplesOf(synthesizeInstrumental(input));
  const b = await samplesOf(synthesizeInstrumental(input));
  assert.equal(a.samples.length, b.samples.length);
  assert.deepEqual(a.samples, b.samples);
  assert.ok(rms(a.samples, 1, a.rate) > 0);
  assert.equal(rms(a.samples, a.rate * 6, a.rate * 8), 0);
  assert.throws(() => synthesizeInstrumental({ ...input, percussion: false }), RangeError);
});

test("free generation remains backward compatible and incompatible rhythmic meters are rejected only when arranged", async () => {
  const free = await samplesOf(synthesizeInstrumental({
    maqam: "راست", bpm: 120, duration: 1, instruments: ["oud"],
    percussion: false, seed: 123,
  }));
  assert.equal(free.samples.length, 32000);
  assert.throws(
    () => synthesizeInstrumental({
      maqam: "راست", bpm: 120, duration: 12, instruments: ["nay"],
      percussion: true, rhythm: "samai", arrangement: makeProject(),
    }), /4\/4/,
  );
});
