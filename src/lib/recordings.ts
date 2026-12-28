/**
 * أرشيف التسجيلات محلياً / local recordings archive (IndexedDB).
 * نستخدم IndexedDB لأن localStorage لا يخزّن ملفات الصوت (Blob).
 */

export type SavedRecording = {
  id: string;
  name: string;
  date: string;
  maqam: string;
  duration: number;
  blob: Blob;
};

const DB = "munshid";
const STORE = "recordings";

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => {
      if (!req.result.objectStoreNames.contains(STORE)) {
        req.result.createObjectStore(STORE, { keyPath: "id" });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error("Cannot open recording archive"));
  });
}

async function tx<T>(mode: IDBTransactionMode, run: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await open();
  return new Promise<T>((resolve, reject) => {
    let transaction: IDBTransaction | undefined;
    let result: T;
    let requestError: DOMException | Error | null = null;
    let settled = false;
    const finish = (error?: DOMException | Error | null) => {
      if (settled) return;
      settled = true;
      db.close();
      if (error) reject(error);
      else resolve(result);
    };
    try {
      transaction = db.transaction(STORE, mode);
      transaction.oncomplete = () => finish(requestError);
      transaction.onabort = () => finish(transaction?.error ?? requestError ?? new Error("Archive transaction aborted"));
      transaction.onerror = () => {
        requestError ??= transaction?.error ?? new Error("Archive transaction failed");
        // Let IndexedDB abort normally; a request success is not a durable commit.
      };
      const req = run(transaction.objectStore(STORE));
      req.onsuccess = () => { result = req.result; };
      req.onerror = () => { requestError = req.error ?? new Error("Archive request failed"); };
    } catch (error) {
      try { transaction?.abort(); } catch { /* already inactive */ }
      finish(error instanceof Error ? error : new Error("Archive transaction failed"));
    }
  });
}

export const saveRecording = (rec: SavedRecording) =>
  tx("readwrite", (s) => s.put(rec) as unknown as IDBRequest<IDBValidKey>);

export const listRecordings = async () => {
  const all = await tx<SavedRecording[]>("readonly", (s) => s.getAll() as IDBRequest<SavedRecording[]>);
  return all.sort((a, b) => b.date.localeCompare(a.date));
};

export const deleteRecording = (id: string) =>
  tx("readwrite", (s) => s.delete(id) as unknown as IDBRequest<undefined>);
