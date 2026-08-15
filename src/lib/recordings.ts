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
    req.onerror = () => reject(req.error);
  });
}

async function tx<T>(mode: IDBTransactionMode, run: (s: IDBObjectStore) => IDBRequest<T>) {
  const db = await open();
  return new Promise<T>((resolve, reject) => {
    const req = run(db.transaction(STORE, mode).objectStore(STORE));
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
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
