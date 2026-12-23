import { issues, type RecordV1 } from "./import-model";

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open("after-hours-assignments", 1);
    request.onupgradeneeded = () => request.result.createObjectStore("doors");
    request.onerror = () => reject(request.error);
    request.onsuccess = () => resolve(request.result);
  });
}

export async function accessDoor(doorId: string, next?: RecordV1): Promise<RecordV1 | null> {
  const db = await openDatabase();
  try {
    return await new Promise<RecordV1 | null>((resolve, reject) => {
      const tx = db.transaction("doors", next ? "readwrite" : "readonly");
      const store = tx.objectStore("doors");
      const read = store.get(doorId);
      tx.onabort = () => reject(tx.error ?? new Error("Invalid or outdated assignment"));
      tx.oncomplete = () => resolve(next ?? read.result ?? null);
      read.onsuccess = () => {
        const old = read.result as RecordV1 | undefined;
        if (old !== undefined && (!old || old.version !== 1 || old.doorId !== doorId ||
          !Array.isArray(old.criteria) || !Array.isArray(old.brief.pages) ||
          !Array.isArray(old.rubric.pages) || issues(old).length)) {
          tx.abort();
          return;
        }
        if (!next) return;
        if (next.doorId !== doorId || next.revision !== (old?.revision ?? 0) + 1 || issues(next).length) {
          tx.abort();
          return;
        }
        store.put(next, doorId);
      };
    });
  } finally {
    db.close();
  }
}
