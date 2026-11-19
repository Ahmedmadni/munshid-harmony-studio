import assert from "node:assert/strict";
import test from "node:test";
import {
  buildSectionCues,
  getActiveCue,
  formatCueTime,
  lyricsAsLrc,
  normalizeNasheedProject,
  newNasheedProject,
} from "../src/lib/nasheed-project.ts";
import { calculateBackingAlignment } from "../src/lib/audio-alignment.ts";

test("default nasheed sections provide predictable bar-based rehearsal cues", () => {
  const project = newNasheedProject();
  const cues = buildSectionCues(project, 120); // 2 s for each 4/4 bar
  assert.equal(cues.length, 4);
  assert.equal(cues[0].startSeconds, 0);
  assert.equal(cues[0].endSeconds, 4);
  assert.equal(cues[1].startSeconds, 4);
  assert.equal(cues[1].endSeconds, 12);
  assert.equal(cues[3].endSeconds, 24);
  assert.equal(getActiveCue(cues, 4)?.id, "verse-1");
  assert.equal(getActiveCue(cues, 24), null);
  assert.equal(getActiveCue(cues, -1), null);
  assert.throws(() => buildSectionCues(project, 0), RangeError);
});

test("text export uses UTF-8-compatible LRC timestamps and splits each verse by line", () => {
  const project = newNasheedProject();
  project.title = "قصيدة تجريبية";
  project.sections[1].lyrics = "يا صاحب الذكر\nأهلا بالوصال";
  project.sections[2].lyrics = "نور وسلام";
  const lrc = lyricsAsLrc(project, 120);
  assert.match(lrc, /\[ti:قصيدة تجريبية\]/);
  assert.match(lrc, /\[00:04.00\]يا صاحب الذكر/);
  assert.match(lrc, /\[00:08.00\]أهلا بالوصال/);
  assert.match(lrc, /\[00:12.00\]نور وسلام/);
  assert.equal(formatCueTime(59.995), "01:00.00");
});

test("malformed locally stored projects cannot inflate duration or overrun UI limits", () => {
  const restored = normalizeNasheedProject({
    version: 1,
    title: "A".repeat(1000),
    sections: [
      { id: "x", type: "verse", label: "x", bars: 999, lyrics: "Hello" },
      { id: "x", type: "unknown", bars: -23, lyrics: false },
    ],
  });
  assert.equal(restored.title.length, 120);
  assert.equal(restored.sections[0].bars, 32);
  assert.equal(restored.sections[1].bars, 1);
  assert.notEqual(restored.sections[0].id, restored.sections[1].id);
  assert.equal(restored.sections[1].type, "verse");
  assert.equal(normalizeNasheedProject(null).sections.length, 4);
});

test("manual accompaniment delay works in both directions", () => {
  assert.deepEqual(calculateBackingAlignment(0, 10), { whenSeconds: 0, skipSeconds: 0 });
  assert.deepEqual(calculateBackingAlignment(500, 10), { whenSeconds: 0.5, skipSeconds: 0 });
  assert.deepEqual(calculateBackingAlignment(-500, 10), { whenSeconds: 0, skipSeconds: 0.5 });
  assert.deepEqual(calculateBackingAlignment(-1200, 1), { whenSeconds: 0, skipSeconds: 0.19999999999999996 });
  assert.throws(() => calculateBackingAlignment(5000, 10), RangeError);
  assert.throws(() => calculateBackingAlignment(0, 0), RangeError);
});
