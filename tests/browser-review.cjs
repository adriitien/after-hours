// Run after build with Playwright available on NODE_PATH and Chrome installed.
const {chromium}=require("playwright");
const fs=require("node:fs/promises");
const assert=require("node:assert/strict");
(async()=>{
 const real=process.argv.includes("--live-tutor");
 const server=require("node:http").createServer(async(req,res)=>{
   if(req.url==="/"){
    res.setHeader("Content-Type","text/html");
    res.end(await fs.readFile(".next/server/app/index.html"));
   }else{res.writeHead(404);res.end()}
 });
 if(real)await new Promise(resolve=>server.listen(0,"127.0.0.1",resolve));
 const origin=real?"http://127.0.0.1:"+server.address().port:"http://localhost:3000";
 const browser=await chromium.launch({channel:"chrome",headless:true});
 try{
 const p=await browser.newPage({reducedMotion:"reduce"});
 p.setDefaultTimeout(15000);
 p.on("pageerror",err=>console.error(err));
 let fixed=false,live=false;
 await p.route("**/*",async route=>{
   const url=new URL(route.request().url());
   if(url.port==="11434"){
     if(live && url.hostname==="127.0.0.1")return route.continue();
     const answer=require("./browser-tutor.cjs").response(route.request().postDataJSON()?.format?.properties??{})??{rule:1,work:1,defect:!fixed,relevant:true,meets:fixed,reason:"Empty input",action:"Check the guard",band:fixed?"high":"low"};
     return route.fulfill({headers:{"Access-Control-Allow-Origin":"*"},json:url.pathname.endsWith("tags")?{models:[{name:"qwen3.5:4b-q4_K_M",size:2e9}]}:{message:{content:JSON.stringify(answer)}}});
   }
   if(url.pathname==="/seed")return route.fulfill({contentType:"text/html",body:"<title>Migration</title>"});
   if(real&&url.pathname==="/")return route.continue();
   if(url.pathname==="/")return route.fulfill({contentType:"text/html",body:await fs.readFile(".next/server/app/index.html")});
   if(url.pathname.startsWith("/_next/static/"))return route.fulfill({path:".next/"+url.pathname.slice(7)});
   return route.abort();
 });
 const click=name=>p.getByRole("button",{name,exact:true}).click();
 await p.goto(origin+"/seed");
 await p.evaluate(()=>new Promise((resolve,reject)=>{
  const req=indexedDB.open("after-hours-assignments",2);
  req.onupgradeneeded=()=>{
    req.result.createObjectStore("doors");
    req.result.createObjectStore("reviews").put("preserved",["legacy","snapshot",""]);
  };
  req.onerror=()=>reject(req.error);
  req.onsuccess=()=>{req.result.close();resolve()};
 }));
 await p.goto(origin+"/");
 await p.locator(".door.preview").press("Enter");
 await click("Import assignment");
 assert.equal(await p.evaluate(()=>new Promise((resolve,reject)=>{
  const req=indexedDB.open("after-hours-assignments");
  req.onsuccess=()=>{
   const db=req.result;
   const read=db.transaction(["reviews","learning"]).objectStore("reviews").get(["legacy","snapshot",""]);
   read.onsuccess=()=>{resolve(read.result);db.close()};
   read.onerror=()=>reject(read.error);
  };
 })), "preserved");
 await p.getByLabel("Assignment title").fill("Test");
 for(const field of await p.locator("textarea").all())await field.fill("Handle empty inputs");
 await click("Add criterion");
 await p.getByLabel("Criterion",{exact:true}).fill("Handle empty inputs");
 for(const box of await p.getByLabel(/I checked/).all())await box.check();
 await click("Save to door");
 await p.locator(".checkpoints summary").click();
 await p.getByLabel("New checkpoint").fill("Handle empty inputs");
 await click("Add checkpoint");
 await click("Focus on Handle empty inputs");
 await p.locator(".review > summary").click();
 for(fixed of [false,true]){
   await p.locator(".review input").setInputFiles({name:"test.py",mimeType:"text/plain",buffer:Buffer.from(fixed?"def mean(xs):\n    if not xs: return 0\n    return sum(xs)/len(xs)":"pass")});
   await click("Save as new revision");
   await click("Review selected item");
   await p.locator(".review article").filter({hasText:fixed?"Possible improvement":"likely issue"}).waitFor();
 }
 await p.getByLabel("What did you work on?").fill("Checked implementation");
 await click("Finish session");
 await p.locator(".focus article").first().getByText(/Check the guard/).first().waitFor();
 await p.reload();
 await p.locator(".door.preview").press("Enter");
 await p.locator(".review > summary").click();
 await p.getByText(/Possible improvement/).waitFor();
 assert.equal(await p.locator(".checkpoints input[type=checkbox]").first().isChecked(),false);
 console.log("Review, comparison, recap, reload and manual confirmation passed");
 if(process.argv.includes("--live-tutor")){
  live=true;
  p.on("requestfailed",r=>console.log(r.url(),r.failure()));
  p.on("console",m=>{if(m.type()==="error")console.log(m.text())});
  await require("./browser-tutor.cjs").live(p,click);
 }else await require("./browser-tutor.cjs").verify(p,click);
 }finally{if(real)server.close();await browser.close()}
})()
