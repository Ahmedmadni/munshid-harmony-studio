import test from "node:test";
import assert from "node:assert/strict";
import { createMp3Converter } from "../src/lib/mp3-converter.ts";

const tick = () => new Promise(resolve => setImmediate(resolve));
// Opaque, non-musical synthetic fixtures; the fake never encodes or plays audio.
const fixture = value => new Blob([Uint8Array.of(value)]);
const bytes = async blob => Array.from(new Uint8Array(await blob.arrayBuffer()));

function mockEngine() {
  const files = new Map();
  let active = 0;
  let max = 0;
  let reads = 0;
  let failNext = false;
  let emptyNext = false;
  const paths = [];
  return {
    files, paths,
    get maxConcurrent() { return max; },
    get reads() { return reads; },
    nextFailure() { failNext = true; },
    nextEmpty() { emptyNext = true; },
    async writeFile(name, data) { files.set(name, data); },
    async exec(args) {
      const input = args[1], output = args.at(-1);
      paths.push([input, output]);
      active++;
      max = Math.max(max, active);
      await tick();
      active--;
      if (failNext) { failNext = false; return 1; }
      files.set(output, emptyNext ? new Uint8Array() : files.get(input));
      emptyNext = false;
      return 0;
    },
    async readFile(name) { reads++; return files.get(name); },
    async deleteFile(name) { if (!files.delete(name)) throw new Error("file absent"); },
  };
}

test("a transient loader failure can be retried without reloading the app", async () => {
  let attempts = 0;
  const engine = mockEngine();
  const convert = createMp3Converter(async () => {
    if (++attempts === 1) throw new Error("synthetic loader failure");
    return engine;
  });
  await assert.rejects(convert(fixture(1)), /loader failure/);
  assert.deepEqual(await bytes(await convert(fixture(2))), [2]);
  assert.equal(attempts, 2);
  assert.equal(engine.files.size, 0);
});

test("parallel callers are serialized with distinct files and cleanup", async () => {
  const engine = mockEngine();
  const convert = createMp3Converter(async () => engine);
  const results = await Promise.all([convert(fixture(3)), convert(fixture(4))]);
  assert.deepEqual(await Promise.all(results.map(bytes)), [[3], [4]]);
  assert.equal(engine.maxConcurrent, 1);
  assert.equal(new Set(engine.paths.flat()).size, 4);
  assert.equal(engine.files.size, 0);
});

test("failed or empty conversions cannot return a stale previous output", async () => {
  const engine = mockEngine();
  const convert = createMp3Converter(async () => engine);
  assert.deepEqual(await bytes(await convert(fixture(5))), [5]);
  engine.nextFailure();
  await assert.rejects(convert(fixture(6)), /conversion failed/);
  assert.equal(engine.reads, 1, "no read after nonzero exit code");
  assert.equal(engine.files.size, 0);
  engine.nextEmpty();
  await assert.rejects(convert(fixture(7)), /no bytes/);
  assert.equal(engine.files.size, 0);
  assert.deepEqual(await bytes(await convert(fixture(8))), [8]);
  assert.equal(engine.files.size, 0);
});
