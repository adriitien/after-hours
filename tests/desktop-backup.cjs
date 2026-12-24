const {chromium}=require("playwright");
const {webview}=require("../desktop/probe.cjs");
const assert=require("node:assert/strict");
const fs=require("node:fs/promises");

const click=(p,name)=>p.getByRole("button",{name,exact:true}).click();
async function raw(p){
  return p.evaluate(async()=>{
    const read=req=>new Promise((resolve,reject)=>{
      req.onsuccess=()=>resolve(req.result);
      req.onerror=()=>reject(req.error);
    });
    const db=await read(indexedDB.open("after-hours-assignments",3));
    const out={};
    for(const name of db.objectStoreNames){
      const s=db.transaction(name).objectStore(name);
      const [k,v]=await Promise.all([read(s.getAllKeys()),read(s.getAll())]);
      out[name]=k.map((key,i)=>[key,v[i]]);
    }
    db.close();
    out.local=Object.entries(localStorage).sort(([a],[b])=>a<b?-1:a>b?1:0);
    return out;
  });
}
async function select(p,file){
  await p.getByLabel("Choose backup").setInputFiles({name:"backup.json",mimeType:"application/json",buffer:Buffer.from(file)});
}
async function download(p){
  const got=p.waitForEvent("download",{timeout:15000});
  await click(p,"Download backup");
  return fs.readFile(await (await got).path(),"utf8");
}
async function source(data){
  const browser=await chromium.launch({channel:"chrome"});
  try{
    const p=await browser.newPage();
    p.setDefaultTimeout(12000);
    await p.route("**/*",r=>{
      const pathname=new URL(r.request().url()).pathname;
      if(pathname==="/")return r.fulfill({path:"out/index.html"});
      if(pathname.startsWith("/_next/static/"))return r.fulfill({path:"out"+pathname});
      return r.abort();
    });
    await p.goto("http://localhost:3000/");
    await p.locator(".door.playable:enabled").waitFor();
    await p.evaluate(data=>new Promise((resolve,reject)=>{
      const req=indexedDB.open("after-hours-assignments",3);
      req.onsuccess=()=>{
        const db=req.result;
        const tx=db.transaction(["doors","reviews","learning"],"readwrite");
        for(const name of db.objectStoreNames)for(const [k,v] of data[name])tx.objectStore(name).add(v,k);
        tx.oncomplete=()=>{db.close();resolve()};
        tx.onabort=()=>reject(tx.error);
      };
      for(const [k,v] of data.local)localStorage.setItem(k,v);
      localStorage.setItem("unrelated","private");
      localStorage.setItem("after-hours-control","transient");
    }),data);
    await p.reload();
    const before=await raw(p);
    await click(p,"Backup and restore");
    const file=await download(p);
    assert.deepEqual(await raw(p),before);
    assert(!file.includes("unrelated")&&!file.includes("after-hours-control"));
    console.log("Chrome download passed, source unchanged");
    return file;
  }finally{await browser.close()}
}

module.exports={raw,select,click};
if(require.main===module)(async()=>{
  const {fixture}=await import("./backup-fixture.mjs");
  const {parseBackup,serialize}=await import("../app/backup.ts");
  const data=fixture().data;
  const file=await source(data);
  assert.deepStrictEqual((await parseBackup(file)).data,data);
  await webview(false,async p=>{
    p.setDefaultTimeout(15000);
    await p.evaluate(()=>localStorage.setItem("other","keep"));
    const initial=await raw(p);
    await click(p,"Backup and restore");
    await select(p,file.replace("Algorithms","damaged"));
    await p.getByText(/file is damaged/).waitFor();
    assert.deepStrictEqual(await raw(p),initial);
    await select(p,file);
    await p.getByText(/session will open paused/).waitFor();
    await p.evaluate(()=>{
      const write=Storage.prototype.setItem;
      Storage.prototype.setItem=function(k,v){
        if(k==="after-hours.demo.v1"){Storage.prototype.setItem=write;throw Error("Simulated quota failure")}
        return write.call(this,k,v);
      };
    });
    await click(p,"Restore backup");
    await p.getByText("Simulated quota failure").waitFor();
    assert.deepStrictEqual(await raw(p),initial);
    console.log("Corrupt file refused and partial write rolled back");
    await click(p,"Restore backup");
    await p.getByText(/Restore verified/).waitFor();
    await click(p,"Reopen hallway");
    await p.locator(".door.preview").filter({hasText:"Algorithms"}).waitFor();
  });
  await webview(true,async p=>{
    const expected=structuredClone(data);
    expected.local.push(["other","keep"]);
    assert.deepStrictEqual(await raw(p),expected);
    await click(p,"Backup and restore");
    const folder=await fs.mkdtemp(require("node:path").join(require("node:os").tmpdir(),"ah73-"));
    const cdp=await p.context().newCDPSession(p);
    await cdp.send("Browser.setDownloadBehavior",{behavior:"allow",downloadPath:folder});
    await click(p,"Download backup");
    let saved;
    for(let i=0;i<80&&!saved;i++){
      await new Promise(resolve=>setTimeout(resolve,150));
      saved=(await fs.readdir(folder)).find(name=>name.endsWith(".json"));
    }
    assert(saved,"WebView2 download missing");
    const exported=await parseBackup(await fs.readFile(require("node:path").join(folder,saved),"utf8"));
    assert.deepStrictEqual(exported.data,data);
    console.log("WebView2 re-export matched Chrome data");
    const changed=fixture();
    await select(p,await serialize(changed));
    await click(p,"Restore backup");
    await p.getByText(/already has different saves/).waitFor();
    assert.deepStrictEqual(await raw(p),expected);
    await select(p,file);
    await click(p,"Restore backup");
    await p.getByText(/Restore verified/).waitFor();
    assert.deepStrictEqual(await raw(p),expected);
    await click(p,"Reopen hallway");
    await p.locator(".door.preview").filter({hasText:"Paused"}).click();
    await p.getByText(/Monitoring off/).first().waitFor();
    await p.getByText(/Review my work.*1 saved revision/).waitFor();
    console.log("All keys and values preserved after restart, conflict refused, retry safe, monitoring off");
  });
})().catch(e=>{console.error(e);process.exitCode=1});
