import { MAX_VOCAL_TAKES, validateVocalTake, type VocalTake } from "./vocal-takes";

/**
 * Save the last editable multitrack working session locally in IndexedDB.
 * This is an opt-in snapshot on the user's device, not cloud synchronization.
 * Uses a separate DB so prior "munshid" audio archives need no migration.
 */
export type VocalSession = {
  id: "working";
  title: string;
  savedAt: string;
  takes: VocalTake[];
};

const DATABASE = "munshid-vocal-sessions";
const STORE = "sessions";

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DATABASE, 1);
    request.onupgradeneeded = () => {
      if (!request.result.objectStoreNames.contains(STORE)) {
        request.result.createObjectStore(STORE, { keyPath: "id" });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("IndexedDB unavailable"));
  });
}

async function transact<T>(
  mode: IDBTransactionMode,
  callback: (store: IDBObjectStore) => IDBRequest<T>,
): Promise<T> {
  const db = await open();
  return new Promise<T>((resolve, reject) => {
    let result: T;
    let transaction: IDBTransaction;
    try {
      transaction = db.transaction(STORE, mode);
      const request = callback(transaction.objectStore(STORE));
      request.onsuccess = () => { result = request.result; };
      transaction.oncomplete = () => { db.close(); resolve(result); };
      transaction.onerror = () => { db.close(); reject(transaction.error); };
      transaction.onabort = () => { db.close(); reject(transaction.error ?? new Error("Write aborted")); };
    } catch (error) {
      db.close();
      reject(error);
    }
  });
}

export async function saveVocalSession(title: string, takes: VocalTake[]): Promise<void> {
  if (!takes.length || takes.length > MAX_VOCAL_TAKES) throw new RangeError("Invalid session size");
  takes.forEach(validateVocalTake);
  const session: VocalSession = {
    id: "working",
    title: title.slice(0, 120),
    savedAt: new Date().toISOString(),
    takes: takes.map((take) => ({ ...take })),
  };
  await transact("readwrite", (store) => store.put(session));
}

export async function loadVocalSession(): Promise<VocalSession | null> {
  const item = await transact<VocalSession | undefined>(
    "readonly",
    (store) => store.get("working") as IDBRequest<VocalSession | undefined>,
  );
  if (!item || !Array.isArray(item.takes) || item.takes.length < 1 ||
      item.takes.length > MAX_VOCAL_TAKES) return null;
  try {
    item.takes.forEach(validateVocalTake);
    return item;
  } catch {
    return null;
  }
}

export async function deleteVocalSession(): Promise<void> {
  await transact("readwrite", (store) => store.delete("working"));
}
