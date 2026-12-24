import {openDatabase} from "./import-store";
import {allowed,encode,forRestore,serialize,stores,validate,type Backup,type Row,type Snapshot} from "./backup";

function localRows():Snapshot["local"]{
  const entries:Snapshot["local"]=[];
  for(const key of Object.keys(localStorage).filter(allowed).sort()){
    const value=localStorage.getItem(key);
    if(value===null)throw Error("Local progress changed. Close other tabs and retry.");
    entries.push([key,value]);
  }
  return entries;
}

function read<T>(request:IDBRequest<T>){
  return new Promise<T>((resolve,reject)=>{
    request.onsuccess=()=>resolve(request.result);
    request.onerror=()=>reject(request.error);
  });
}

async function snapshot(tx:IDBTransaction):Promise<Snapshot>{
  async function rows(name:typeof stores[number]):Promise<Row[]>{
    const store=tx.objectStore(name);
    const [keys,values]=await Promise.all([read(store.getAllKeys()),read(store.getAll())]);
    return keys.map((key,i)=>[key as Row[0],values[i]]);
  }
  const [doors,reviews,learning]=await Promise.all(stores.map(rows));
  return {doors,reviews,learning,local:localRows()};
}

function complete(tx:IDBTransaction){
  return new Promise<void>((resolve,reject)=>{
    tx.oncomplete=()=>resolve();
    tx.onabort=()=>reject(tx.error??Error("Storage transaction cancelled."));
  });
}

export async function exportSave(){
  const db=await openDatabase();
  try{
    const tx=db.transaction([...stores],"readonly");
    const [data]=await Promise.all([snapshot(tx),complete(tx)]);
    if(!data.local.length&&!stores.some(name=>data[name].length))
      throw Error("No saved progress here. Open the Chrome profile and address where you studied.");
    return await serialize({format:"after-hours",version:1,schema:3,saved:Date.now(),origin:location.origin,data});
  }finally{db.close()}
}

// Never clear or replace data. Keep all IDB requests in one transaction and do
// synchronous local writes only after read-back. An exact retry is safe if the
// process exits between those writes and the browser's transaction commit.
export async function restoreSave(backup:Backup){
  const target=forRestore(backup);
  validate(target);
  const db=await openDatabase();
  const added:Snapshot["local"]=[];
  try{
    const tx=db.transaction([...stores],"readwrite",{durability:"strict"});
    const done=complete(tx);
    void done.catch(()=>{});
    try{
      const current=await snapshot(tx);
      const conflict=Error("This profile already has different saves. Nothing was replaced. Use an empty profile.");
      const populated=stores.some(name=>current[name].length);
      if(populated&&stores.some(name=>encode(current[name])!==encode(target[name])))throw conflict;
      const desired=new Map(target.local);
      if(current.local.some(([k,v])=>desired.get(k)!==v))throw conflict;
      if(!populated){
        for(const name of stores){
          const store=tx.objectStore(name);
          for(const [key,value] of target[name])store.add(value,key);
        }
      }
      const verified=await snapshot(tx);
      for(const name of stores)if(encode(verified[name])!==encode(target[name]))throw Error("Record verification failed.");
      for(const [k,v] of target.local){
        if(localStorage.getItem(k)===null){
          localStorage.setItem(k,v);
          added.push([k,v]);
        }
      }
      if(encode(localRows())!==encode(target.local))throw conflict;
      await done;
    }catch(error){
      try{tx.abort()}catch{}
      await done.catch(()=>{});
      for(const [k,v] of added)if(localStorage.getItem(k)===v)localStorage.removeItem(k);
      throw error;
    }
  }finally{db.close()}
}
