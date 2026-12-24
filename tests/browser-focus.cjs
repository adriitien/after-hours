// Use Chrome for Testing with CHROME_TEST set. Only the native process is simulated.
const {chromium}=require("playwright");
const fs=require("node:fs/promises");
const assert=require("node:assert/strict");
const path=require("node:path");
(async()=>{
 const extension=path.resolve("monitor/extension");
 const browser=await chromium.launchPersistentContext("",{
   executablePath:process.env.CHROME_TEST,headless:true,channel:"chromium",
   args:["--disable-extensions-except="+extension,"--load-extension="+extension]
 });
 try{
 const worker=browser.serviceWorkers()[0]??await browser.waitForEvent("serviceworker",{timeout:12000});
 console.log("Unpacked extension",worker.url());
 if(process.argv.includes("--native")){
   const hosts=["local.after_hours.focus"];
   if(process.argv.includes("--desktop"))hosts.push("local.after_hours.desktop");
   for(const host of hosts){
   const response=await worker.evaluate(host=>new Promise(resolve=>{
     const port=chrome.runtime.connectNative(host);
     port.onDisconnect.addListener(()=>resolve(chrome.runtime.lastError?.message??"closed"));
     port.onMessage.addListener(m=>{resolve(m.type);port.disconnect()});
     port.postMessage({type:"ping"});
     setTimeout(()=>resolve("timeout"),7000);
   }),host);
   assert.equal(response,"pong",host);
   console.log(host,"round trip passed without starting monitoring");
   }
 }
 await worker.evaluate(()=>{
   globalThis.events=[];globalThis.acks=[];
   chrome.runtime.connectNative=()=>({
     onMessage:{addListener(f){globalThis.emit=f}},
     onDisconnect:{addListener(f){globalThis.drop=f}},
     disconnect(){events.push("stop")},
     postMessage(m){if(m.type==='ack')acks.push(m);events.push(m.type);if(m.type==="start")emit({type:"sample",source:"editor"})}
   });
 });
 const p=browser.pages()[0];
 p.setDefaultTimeout(9000);
 p.on("pageerror",console.error);
 await browser.route("**/*",async r=>{
   const url=new URL(r.request().url());
   if(url.hostname==="www.youtube.com")return r.fulfill({contentType:"text/html",body:"<title>Python priority queue private words</title>"});
   if(url.pathname==="/")return r.fulfill({contentType:"text/html",body:await fs.readFile(".next/server/app/index.html")});
   if(url.pathname.startsWith("/_next/static/"))return r.fulfill({path:".next/"+url.pathname.slice(7)});
   return r.abort();
 });
 const click=name=>p.getByRole("button",{name,exact:true}).click();
 await p.goto("http://localhost:3000/");
 await p.locator(".door.preview").press("Enter");
 await click("Import assignment");
 await p.getByLabel("Assignment title").fill("COMP3411");
 for(const field of await p.locator("textarea").all())await field.fill("Python priority queue");
 for(const box of await p.getByLabel(/I checked/).all())await box.check();
 await click("Save to door");
 await p.getByLabel("Focus goal").fill("Implement Python priority queue");
 assert.deepEqual(await worker.evaluate(()=>events),[]);
 const timed=process.argv.includes("--timed");
 if(timed)await p.evaluate(()=>{window.testTime=Date.now();Date.now=()=>window.testTime});
 await p.getByLabel("Monitor this session").check();
 await click("Start focus session");
 await p.getByText(/Monitoring · work/).waitFor();
 if(timed){
   // Simulate a stable six-second input cadence, keeping the actual extension and application.
   const tick=async source=>{
     await p.evaluate(()=>{window.testTime+=6000});
     await worker.evaluate(source=>new Promise((resolve,reject)=>{
       const before=acks.length;
       emit({type:"sample",source});
       const limit=Date.now()+4000;
       const id=setInterval(()=>{
         if(acks.length>before){clearInterval(id);resolve()}
         else if(Date.now()>limit){clearInterval(id);reject(Error("No acknowledgement"))}
       },10);
     }),source);
   };
   const batch=async(n,s)=>{for(let i=0;i<n;i++)await tick(s)};
   await batch(149,"editor");
   await p.getByText("0 light pools lit",{exact:true}).waitFor();
   await tick("social");
   await p.getByText("1 light pool lit",{exact:true}).waitFor();
   await batch(29,"social");
   assert.equal(await worker.evaluate(()=>acks.some(a=>a.remind)),false);
   await tick("social");
   assert.equal(await worker.evaluate(()=>acks.filter(a=>a.remind).length),1);
   await worker.evaluate(()=>emit({type:"research"}));
   await p.getByText(/3m 0s research/).first().waitFor();
   await tick("away");
   await batch(10,"away");
   await worker.evaluate(()=>emit({type:"pause"}));
   await p.getByRole("button",{name:"Resume timer"}).waitFor();
   await p.evaluate(()=>{window.testTime+=120000});
   await p.getByLabel("What did you work on?").fill("Verified isolated focus test");
   await click("Finish session");
   await p.getByText("Focus privacy and learning").waitFor();
   await p.reload();
   await p.locator(".door.preview").press("Enter");
   const text=await p.locator(".attention-summary").first().innerText();
   console.log(text);
   for(const term of ["18m 6s focused","21m 6s elapsed","15m 0s direct work","3m 6s research","2m 0s breaks","1m 0s idle","Corrections 1"])assert.ok(text.includes(term),term);
   await p.getByText("1 light pool lit",{exact:true}).waitFor();
   assert.equal(await p.evaluate(()=>Object.keys(localStorage).filter(k=>k.startsWith("after-hours-focus-")).length),0);
   await p.getByText("Focus privacy and learning").click();
   await p.getByText(/1 productive and 0 distraction examples/).waitFor();
   console.log("Timed pool, reminder, correction, tray pause, recap, reload and model update passed");
   return;
 }
 const video=await browser.newPage();
 await video.goto("https://www.youtube.com/");
 await video.bringToFront();
 await worker.evaluate(()=>emit({type:"sample",source:"chrome"}));
 await p.getByText(/Monitoring · research/).waitFor();
 await video.close();
 await p.waitForTimeout(1100);
 await worker.evaluate(()=>emit({type:"sample",source:"social"}));
 await p.getByText(/Monitoring · distraction/).waitFor();
 assert.ok(!JSON.stringify(await p.evaluate(()=>({...localStorage}))).includes("private words"));
 await click("Pause timer");
 await p.getByText("Monitoring off",{exact:true}).waitFor();
 await p.reload();
 await p.locator(".door.preview").press("Enter");
 await p.getByText("Review and correct time").click();
 await p.getByLabel("Interval 1",{exact:true}).selectOption("work");
 await click("Resume timer");
 await p.getByText(/Monitoring · work/).waitFor();
 await worker.evaluate(()=>drop());
 await p.getByText(/Monitoring off. Check/).waitFor();
 await p.getByLabel("What did you work on?").fill("Solved the queue");
 await click("Finish session");
 // The live summary also shows the correction while the IndexedDB write is pending.
 await p.getByText("Focus privacy and learning").waitFor();
 await p.getByText(/Corrections 1/).first().waitFor();
 assert.equal(await p.evaluate(()=>Object.keys(localStorage).filter(k=>k.startsWith("after-hours-focus-")).length),0);
 await p.getByText("Focus privacy and learning").click();
 p.once("dialog",d=>d.accept());
 await click("Clear monitoring data");
 await p.getByText("Focus privacy and learning").waitFor({state:"hidden"});
 console.log("Focus extension, active title, pause, reload, correction, disconnect, finish and deletion passed");
 }finally{await browser.close()}
})().catch(err=>{console.error(err);process.exitCode=1});
