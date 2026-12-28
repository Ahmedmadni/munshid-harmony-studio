import test from "node:test";
import assert from "node:assert/strict";
import { saveRecording, deleteRecording, listRecordings } from "../src/lib/recordings.ts";

const tick = () => new Promise(resolve => setImmediate(resolve));
const sample = { id: "test", name: "synthetic archive record", date: "2026-01-01", maqam: "-", duration: 0, blob: new Blob([Uint8Array.of(1, 2, 3)]) };

function mockArchive({ result, throwOnRequest = false } = {}) {
  const original = globalThis.indexedDB;
  let closeCount = 0;
  let abortCount = 0;
  const request = { result, error: null, onsuccess: null, onerror: null };
  const produce = () => {
    if (throwOnRequest) throw new Error("synthetic quota failure");
    return request;
  };
  const transaction = {
    error: null, oncomplete: null, onabort: null, onerror: null,
    objectStore: () => ({ put: produce, delete: produce, getAll: produce }),
    abort: () => { abortCount++; },
  };
  const db = { close: () => { closeCount++; }, transaction: () => transaction };
  globalThis.indexedDB = {
    open: () => {
      const opening = { result: db, onsuccess: null };
      queueMicrotask(() => opening.onsuccess?.());
      return opening;
    },
  };
  return {
    request, transaction,
    get closed() { return closeCount; },
    get aborted() { return abortCount; },
    restore() { if (original === undefined) delete globalThis.indexedDB; else globalThis.indexedDB = original; },
  };
}

test("archive save waits for the durable transaction, then closes the connection", async () => {
  const driver = mockArchive({ result: "test" });
  try {
    let completed = false;
    const save = saveRecording(sample).then(value => { completed = true; return value; });
    await tick();
    driver.request.onsuccess();
    await tick();
    assert.equal(completed, false, "request success alone is not a transaction commit");
    assert.equal(driver.closed, 0);
    driver.transaction.oncomplete();
    assert.equal(await save, "test");
    assert.equal(driver.closed, 1);
  } finally { driver.restore(); }
});

test("save and delete reject a transaction abort even after request success", async () => {
  for (const work of [() => saveRecording(sample), () => deleteRecording("test")]) {
    const driver = mockArchive();
    try {
      const pending = work();
      const failure = assert.rejects(pending, /synthetic transaction abort/);
      await tick();
      driver.request.onsuccess();
      driver.transaction.error = new Error("synthetic transaction abort");
      driver.transaction.onabort();
      await failure;
      assert.equal(driver.closed, 1);
    } finally { driver.restore(); }
  }
});

test("archive read closes the connection on complete and sorts returned records", async () => {
  const older = { ...sample, id: "older" };
  const newer = { ...sample, id: "newer", date: "2026-02-01" };
  const driver = mockArchive({ result: [older, newer] });
  try {
    const pending = listRecordings();
    await tick();
    driver.request.onsuccess();
    driver.transaction.oncomplete();
    assert.deepEqual((await pending).map(record => record.id), ["newer", "older"]);
    assert.equal(driver.closed, 1);
  } finally { driver.restore(); }
});

test("synchronous request failure rejects and releases the transaction and connection", async () => {
  const driver = mockArchive({ throwOnRequest: true });
  try {
    await assert.rejects(saveRecording(sample), /synthetic quota failure/);
    assert.equal(driver.aborted, 1);
    assert.equal(driver.closed, 1);
  } finally { driver.restore(); }
});
