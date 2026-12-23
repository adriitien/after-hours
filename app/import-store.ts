import { issues, type RecordV1 } from "./import-model";

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open("after-hours-assignments", 2);
    request.onupgradeneeded = event => {
      if (!event.oldVersion) request.result.createObjectStore("doors");
      request.result.createObjectStore("reviews");
    };
    request.onblocked = () => reject(Error("Close other After Hours tabs and reload."));
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      request.result.onversionchange = () => request.result.close();
      resolve(request.result);
    };
  });
}

export async function accessDoor(doorId: string, next?: RecordV1): Promise<RecordV1 | null> {
  const db = await openDatabase();
  try {
    return await new Promise<RecordV1 | null>((resolve, reject) => {
      const tx = db.transaction(["doors","reviews"], next ? "readwrite" : "readonly");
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
        if (old && old.id !== next.id) tx.objectStore("reviews").delete(range(old.id));
        store.put(next, doorId);
      };
    });
  } finally {
    db.close();
  }
}

import type { Work, Result } from "./reviewer";
export type Entry = {work:Work} | {workId:string; result:Result};
const range=(id:string)=>IDBKeyRange.bound([id],[id,[]]);

// Append only. A replaced door cannot receive late model responses.
export async function journal(r:RecordV1,entry?:Entry,clear=false):Promise<Entry[]>{
  const db=await openDatabase();
  try{
    return await new Promise((resolve,reject)=>{
      const tx=db.transaction(["doors","reviews"],entry||clear?"readwrite":"readonly");
      const store=tx.objectStore("reviews");
      const door=tx.objectStore("doors").get(r.doorId);
      let data:Entry[]=[];
      tx.oncomplete=()=>resolve(data);
      tx.onabort=()=>reject(Error("Review save failed. Check storage or reload after changes in another tab."));
      door.onsuccess=()=>{
        if(door.result?.id!==r.id||door.result.revision!==r.revision){tx.abort();return}
        if(clear)store.delete(range(r.id));
        else if(entry)store.add(entry,[r.id,"work" in entry?entry.work.id:entry.workId,
          "work" in entry?"":entry.result.target.id]);
        else{
          const read=store.getAll(range(r.id));
          read.onsuccess=()=>{data=read.result};
        }
      };
    });
  }finally{db.close()}
}
