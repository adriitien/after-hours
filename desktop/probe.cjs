const {chromium}=require("playwright");
const {spawn,execFileSync}=require("node:child_process");
const fs=require("node:fs"), path=require("node:path"), os=require("node:os");
const assert=require("node:assert/strict");
const sleep=require("node:timers/promises").setTimeout;
const bin=path.join(os.homedir(),"Downloads","AfterHours71");
const root=fs.mkdtempSync(path.join(os.tmpdir(),"ah71-"));
const ps=cmd=>execFileSync("powershell.exe",["-NoProfile","-Command",cmd],{encoding:"utf8",windowsHide:true}).trim();
function pdf(){
 const stream="BT /F1 14 Tf 35 710 Td (Handle empty inputs) Tj ET";
 const objects=["/Type /Catalog /Pages 2 0 R","/Type /Pages /Kids [3 0 R] /Count 1",
 "/Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R",
 "/Type /Font /Subtype /Type1 /BaseFont /Helvetica","/Length "+stream.length+" >>\nstream\n"+stream+"\nendstream"];
 let body="%PDF-1.4\n",xref="xref\n0 6\n0000000000 65535 f \n";
 objects.forEach((obj,i)=>{
   xref+=String(body.length).padStart(10,"0")+" 00000 n \n";
   body+=(i+1)+" 0 obj\n<< "+obj+(i===4?"":" >>")+"\nendobj\n";
 });
 return Buffer.from(body+xref+"trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n"+body.length+"\n%%EOF");
}
async function check(p,restart){
 const click=name=>p.getByRole("button",{name,exact:true}).click();
 if(restart){
   assert.ok(await p.evaluate(()=>localStorage.getItem("after-hours.demo.v1")));
   await p.locator(".door.preview").filter({hasText:"Offline probe"}).click();
   await p.getByText(/Review my work.*1 saved revision/).waitFor();
   console.log("Restored demo, assignment and revision");
   return;
 }
 await p.locator(".door.playable").first().click();
 await click("Start session");
 await p.locator(".door.preview").click();
 await click("Import assignment");
 await p.getByLabel("Assignment title").fill("Offline probe");
 await p.getByLabel("Assignment brief PDF").setInputFiles({name:"test.pdf",mimeType:"application/pdf",buffer:pdf()});
 await p.waitForFunction(()=>document.querySelector("textarea")?.value.includes("Handle empty inputs"));
 await p.waitForFunction(()=>[...document.querySelectorAll("canvas")].some(c=>c.width>300 && c.getContext("2d").getImageData(0,0,c.width,c.height).data.some((v,i)=>i%4===3&&v)));
 await click("Rubric included in brief");
 await click("Add criterion");
 await p.getByLabel("Criterion",{exact:true}).fill("Handle empty inputs");
 for(const box of await p.getByLabel(/I checked/).all())await box.check();
 await click("Save to door");
 await p.locator(".review > summary").click();
 const {ZipWriter,Uint8ArrayWriter,TextReader}=await import("@zip.js/zip.js");
 const zip=new ZipWriter(new Uint8ArrayWriter(),{useWebWorkers:false});
 await zip.add("demo.py",new TextReader("print(42)"));
 await p.locator(".review input").setInputFiles({name:"test.zip",mimeType:"application/zip",buffer:Buffer.from(await zip.close())});
 await p.getByText("Inspect extracted work and omissions").click();
 await p.getByText(/print\(42\)/).first().waitFor();
 await click("Save as new revision");
 await p.getByText(/Review my work.*1 saved revision/).waitFor();
 console.log("Demo, PDF, ZIP, revision passed");
}
async function run(chrome,url,restart,scenario=check,assets="out"){
 const profile=path.join(root,chrome?"chrome":"webview");
 const portFile=path.join(profile,chrome?"":"EBWebView","DevToolsActivePort");
 if(fs.existsSync(portFile))fs.unlinkSync(portFile);
 const start=Date.now();
 const child=chrome?spawn("C:/Program Files/Google/Chrome/Application/chrome.exe",
 ["--user-data-dir="+profile,"--no-first-run","--no-default-browser-check","--disable-background-networking","--remote-debugging-port=0","--window-size=1100,700","--app="+url]):
 spawn(path.join(bin,"Probe.exe"),[path.resolve(assets),profile]);
 child.stderr.pipe(process.stderr);
 let browser,p;
 try{
   for(let i=0;i<150&&!fs.existsSync(portFile)&&child.exitCode===null;i++)await sleep(100);
   const port=parseInt(fs.readFileSync(portFile,"utf8"));
   browser=await chromium.connectOverCDP("http://127.0.0.1:"+port,{timeout:10000});
   for(let i=0;i<100&&!p;i++){
     p=browser.contexts()[0].pages().find(t=>t.url().startsWith(url)); if(!p)await sleep(100);
   }
   assert.ok(p,"missing app page");
   p.setDefaultTimeout(8000);
   p.on("pageerror",e=>console.error(e.message));
   p.on("console",m=>{if(["warning","error"].includes(m.type()))console.log(m.location().url,m.text().slice(0,250))});
   await p.locator(".door.playable:enabled").first().waitFor();
   console.log(chrome?"Chrome":"WebView",browser.version(),restart?"restart":"fresh",Date.now()-start,"ms",p.url());
   if(scenario===check && !restart && !process.argv.includes("--quick")){
     await p.setViewportSize({width:1100,height:700});
     await p.screenshot({path:path.join(bin,chrome?"chrome.png":"webview.png")});
     console.log(await p.evaluate(()=>[innerWidth,innerHeight,document.visibilityState,document.getAnimations().map(a=>a.animationName)]));
     await sleep(1500);
     const cdp=await browser.newBrowserCDPSession();
     const ids=(await cdp.send("SystemInfo.getProcessInfo")).processInfo.map(x=>x.id);
     for(const motion of ["no-preference","reduce"]){
       await p.emulateMedia({reducedMotion:motion});
       await sleep(900);
       console.log(motion,ps("$ids=@("+[...new Set([...ids,child.pid])].join(",")+"); $a=Get-Process -Id $ids -ErrorAction SilentlyContinue; $cpu=($a|Measure-Object CPU -Sum).Sum; Start-Sleep -Seconds 6; $b=Get-Process -Id $ids -ErrorAction SilentlyContinue; [pscustomobject]@{Count=$b.Count;PrivateMiB= [math]::Round(($b|Measure-Object PrivateMemorySize64 -Sum).Sum/1MB);CPUpercent=[math]::Round(((($b|Measure-Object CPU -Sum).Sum-$cpu)*100/6/[Environment]::ProcessorCount),2)}|ConvertTo-Json -Compress"));
     }
   }
   if(process.argv.includes("--quick")){
     const failures=[];
     p.on("requestfailed",r=>failures.push(r.url()));
     await p.reload();
     await p.locator(".door.playable:enabled").first().waitFor();
     console.log("Reload failures",failures);
   }
   await scenario(p,restart);
 }catch(e){
   if(p)console.log((await p.locator("body").innerText()).slice(-450));
   throw e;
 }finally{
   if(child.exitCode===null)ps("(Get-Process -Id "+child.pid+").CloseMainWindow()");
   if(browser)await browser.close();
   for(let i=0;i<60&&child.exitCode===null;i++)await sleep(100);
   if(child.exitCode===null){child.kill();throw Error("Host failed to close")}
   await sleep(800);
 }
}
exports.webview=(restart,scenario,assets)=>run(false,"https://after-hours.test/",restart,scenario,assets);
if(require.main===module)(async()=>{
 console.log(root);
 if(!process.argv.includes("--chrome-only")){
   for(const restart of [false,true])await run(false,"https://after-hours.test/",restart);
 }
 // Temporary static server for the Chrome comparison only.
 const server=require("node:http").createServer((req,res)=>{
   const url=new URL(req.url,"http://127.0.0.1");
   const file=path.resolve("out","."+decodeURIComponent(url.pathname));
   if(!file.startsWith(path.resolve("out")+path.sep)||!fs.statSync(file,{throwIfNoEntry:false})?.isFile()){
     res.writeHead(404).end();return;
   }
   const mime={".js":"text/javascript",".mjs":"text/javascript",".css":"text/css",".html":"text/html",".woff2":"font/woff2"};
   res.setHeader("Content-Type",mime[path.extname(file)]||"application/octet-stream");
   fs.createReadStream(file).pipe(res);
 });
 await new Promise(resolve=>server.listen(0,"127.0.0.1",resolve));
 try{
   for(const restart of [false,true])await run(true,"http://127.0.0.1:"+server.address().port+"/index.html",restart);
 }finally{server.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
