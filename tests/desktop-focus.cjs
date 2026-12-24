// Run on Windows after desktop/build-probe.ps1 and a desktop export.
// A disposable Chrome extension and unique native registration never touch the installed host.
const {chromium}=require("playwright");
const {spawn,execFileSync}=require("node:child_process");
const fs=require("node:fs"),path=require("node:path"),os=require("node:os");
const assert=require("node:assert/strict");
const sleep=require("node:timers/promises").setTimeout;
const root=fs.mkdtempSync(path.join(os.tmpdir(),"ah72-"));
const bin=path.join(os.homedir(),"Downloads","AfterHours71");
const name="local.after_hours.test_"+process.pid;
const ext=path.join(root,"extension");
const exec=(file,...args)=>execFileSync(file,args,{windowsHide:true,encoding:"utf8"});
const keys=[];
const extended=process.argv.includes("--events");
async function until(fn,label){
  for(let i=0;i<150;i++){if(await fn())return;await sleep(150)}
  throw Error("Timeout: "+label);
}
function prepare(){
  for(const f of fs.readdirSync(bin).filter(f=>f.endsWith(".dll")||f==="Probe.exe"))
    fs.copyFileSync(path.join(bin,f),path.join(root,f));
  fs.cpSync("monitor/extension",ext,{recursive:true});
  const worker=path.join(ext,"worker.js");
  fs.writeFileSync(worker,fs.readFileSync(worker,"utf8").replaceAll("local.after_hours.desktop",name)+
    "\nglobalThis.pair=pairDesktop;globalThis.busy=()=>!!owner;\n");
  // Replace the foreground and idle inputs before compiling. No live sampling or auto-clicking consent.
  const source=fs.readFileSync("monitor/Focus.cs","utf8");
  const sample=source.slice(source.indexOf("  string Sample()"),source.indexOf("    uint id;"));
  // Exercise real Win32 HWND-to-PID classification using only the known test window.
  const fake=source.replace(sample,`  int n;
  string Sample(){
    if(n++>0)return "chrome";
    var window=Process.GetProcessById(desktopPid).MainWindowHandle;
`)
    // Retain both real callback bodies and deliver synthetic Windows event arguments.
    .replace("Microsoft.Win32.SystemEvents.SessionSwitch+=","Microsoft.Win32.SessionSwitchEventHandler session=")
    .replace("Microsoft.Win32.SystemEvents.PowerModeChanged+=","Microsoft.Win32.PowerModeChangedEventHandler power=")
    .replace("new Thread(Read)",`timer.Tick+=(s,e)=>{
      var dir=AppDomain.CurrentDomain.BaseDirectory;
      if(File.Exists(Path.Combine(dir,"lock.fixture")))
        session(this,new Microsoft.Win32.SessionSwitchEventArgs(Microsoft.Win32.SessionSwitchReason.SessionLock));
      if(File.Exists(Path.Combine(dir,"sleep.fixture")))
        power(this,new Microsoft.Win32.PowerModeChangedEventArgs(Microsoft.Win32.PowerModes.Suspend));
    };
    new Thread(Read)`)
    .replace(/if\(MessageBox\.Show.*!=DialogResult.Yes\)/,'if(File.Exists(Path.Combine(AppDomain.CurrentDomain.BaseDirectory,"deny")))');
  assert(!fake.includes("var window=GetForegroundWindow()")&&!fake.includes("MessageBox.Show("));
  const filename=path.join(root,"Fake.cs");
  fs.writeFileSync(filename,fake);
  exec(path.join(process.env.WINDIR,"Microsoft.NET/Framework64/v4.0.30319/csc.exe"),
    "/nologo","/define:PROBE","/target:winexe","/r:System.Web.Extensions.dll","/out:"+path.join(root,"Focus.exe"),filename,path.resolve("monitor/SessionPipe.cs"));
}
function register(id){
  const manifest=path.join(root,"host.json");
  fs.writeFileSync(manifest,JSON.stringify({name,description:"After Hours synthetic test",type:"stdio",
    path:path.join(root,"Focus.exe"),allowed_origins:["chrome-extension://"+id+"/"]}));
  for(const product of ["Google\\Chrome","Google\\Chrome for Testing","Chromium"]){
    const key="HKCU\\Software\\"+product+"\\NativeMessagingHosts\\"+name;
    let present=false;
    try{execFileSync("reg.exe",["query",key],{stdio:"ignore",windowsHide:true});present=true}catch{}
    assert(!present);
    exec("reg.exe","add",key,"/ve","/t","REG_SZ","/d",manifest,"/f");
    keys.push(key);
  }
}
async function main(){
  console.log(root);
  assert(process.env.CHROME_TEST);
  prepare();
  const chrome=await chromium.launchPersistentContext(path.join(root,"chrome"),{
    executablePath:process.env.CHROME_TEST,headless:false,
    args:["--disable-extensions-except="+ext,"--load-extension="+ext]});
  let child,browser;
  try{
    const worker=chrome.serviceWorkers()[0]??await chrome.waitForEvent("serviceworker");
    register(new URL(worker.url()).hostname);
    const ping=await worker.evaluate(name=>new Promise(resolve=>{
      const port=chrome.runtime.connectNative(name);
      port.onDisconnect.addListener(()=>resolve(chrome.runtime.lastError?.message??"closed"));
      port.onMessage.addListener(m=>{resolve(m.type);port.disconnect()});
      port.postMessage({type:"ping"});
      setTimeout(()=>resolve("timeout"),8000);
    }),name);
    assert.equal(ping,"pong");
    console.log("Chrome Native Messaging pong");
    const pair=()=>worker.evaluate(()=>pair());
    const free=()=>until(()=>worker.evaluate(()=>!busy()),"extension disconnect");
    await pair();await free();
    console.log("Pair without waiting desktop refused");
    const tab=chrome.pages()[0];
    await tab.route("**/*",r=>r.fulfill({contentType:"text/html",body:"<title>Python queue private words</title>"}));
    await tab.goto("https://github.com/example");
    const profile=path.join(root,"web");
    child=spawn(path.join(root,"Probe.exe"),[path.resolve("out"),profile,...(extended?["--visibility-test"]:[])]);
    const file=path.join(profile,"EBWebView","DevToolsActivePort");
    await until(()=>fs.existsSync(file),"WebView");
    browser=await chromium.connectOverCDP("http://127.0.0.1:"+parseInt(fs.readFileSync(file,"utf8")));
    let p;
    await until(()=>p=browser.contexts()[0].pages().find(t=>t.url().startsWith("https://after-hours.test/")),"page");
    p.setDefaultTimeout(20000);
    await p.exposeFunction("traceStatus",s=>console.log("Status",s));
    await p.evaluate(()=>{
      let last;
      new MutationObserver(()=>{
        const s=document.querySelector(".attention strong[role=status]")?.textContent;
        if(s && s!==last){last=s;traceStatus(s)}
      }).observe(document.body,{subtree:true,childList:true,characterData:true});
    });
    const click=name=>p.getByRole("button",{name,exact:true}).click();
    const wait=re=>p.locator(".attention strong[role=status]").filter({hasText:re}).waitFor();
    await p.locator(".door.preview").click();
    await click("Import assignment");
    await p.getByLabel("Assignment title").fill("Test");
    for(const field of await p.locator("textarea").all())await field.fill("Python queue");
    for(const box of await p.getByLabel(/I checked/).all())await box.check();
    await click("Save to door");
    await p.getByLabel("Focus goal").fill("Python queue");
    await p.getByLabel("Monitor this session").check();
    await click("Start focus session");
    await wait(/Extensions menu/);
    await click("Stop monitoring");
    await pair();await free();
    await click("Connect monitor");await wait(/Extensions menu/);
    // A different executable must receive zero bytes, even for the same Windows user.
    const suffix=exec("powershell.exe","-NoProfile","-Command",
      "[Security.Principal.WindowsIdentity]::GetCurrent().User.Value + '.' + [Diagnostics.Process]::GetCurrentProcess().SessionId").trim();
    const received=await new Promise((resolve,reject)=>{
      let size=0,connected=false;
      const client=require("node:net").connect("\\\\.\\pipe\\AfterHours.Focus."+suffix);
      client.on("connect",()=>connected=true);
      client.on("data",buf=>size+=buf.length);
      client.on("error",err=>{if(!connected||err.code!=="ECONNRESET")reject(err)});
      client.on("close",()=>resolve(size));
      client.setTimeout(5000,()=>client.destroy(Error("Unexpected peer accepted")));
    });
    assert.equal(received,0);
    await wait(/Monitoring off/);
    console.log("Unexpected executable refused before sending preferences");
    await click("Connect monitor");await wait(/Extensions menu/);
    const deny=path.join(root,"deny");
    fs.writeFileSync(deny,"");
    await pair();await free();await wait(/Monitoring off/);
    fs.unlinkSync(deny);
    console.log("Cancelled pairing and simulated denial passed");
    await click("Connect monitor");await wait(/Extensions menu/);
    await p.evaluate(()=>{window.samples=[];window.addEventListener("message",e=>{
      if(e.data?.type==="sample")samples.push(e.data);
    })});
    await pair();await wait(/work.*study/);
    await tab.bringToFront();
    await wait(/reference/);
    await sleep(14000);
    await wait(/reference/);
    const samples=await p.evaluate(()=>samples);
    assert(samples.length>=5 && samples.some(s=>s.source==="reference"&&s.match===2));
    assert(!/private words|github|Python/.test(JSON.stringify(samples)));
    console.log("Study, Chrome topic match, category-only samples and lease renewal passed",samples.length);
    await click("Stop monitoring");await free();
    await click("Connect monitor");await wait(/Extensions menu/);await pair();await wait(/work.*study/);
    await p.reload();await free();
    await p.locator(".door.preview").click();
    await wait(/Monitoring off/);
    await click("Resume timer");
    await wait(/Monitoring off/);
    await free();
    await click("Connect monitor");await wait(/Extensions menu/);await pair();await wait(/work.*study/);
    if(extended){
      await p.evaluate(()=>{window.samples=[];window.addEventListener("message",e=>{
        if(e.data?.type==="sample")samples.push(e.data);
      })});
      for(const event of ["lock","sleep"]){
        const hidden=path.join(profile,"hide.fixture"), trigger=path.join(root,event+".fixture");
        const visibility=path.join(profile,"visibility.txt");
        const state=()=>fs.existsSync(visibility)&&fs.readFileSync(visibility,"utf8");
        const before=await p.evaluate(()=>samples.length);
        await browser.close();
        fs.writeFileSync(hidden,"");
        await until(()=>state()==='"hidden"',"probe hidden");
        if(event==="lock"){
          await sleep(125000);
        }
        fs.writeFileSync(trigger,"");
        await free();
        fs.unlinkSync(trigger);
        fs.unlinkSync(hidden);
        await until(()=>state()==='"visible"',"probe restored");
        browser=await chromium.connectOverCDP("http://127.0.0.1:"+parseInt(fs.readFileSync(file,"utf8")));
        p=browser.contexts()[0].pages().find(t=>t.url().startsWith("https://after-hours.test/"));
        if(event==="lock"){
          const count=await p.evaluate(()=>samples.length)-before;
          console.log("Hidden samples in 125 seconds",count);
          assert(count>=35);
        }

        await click("Resume timer");
        await wait(/Monitoring off/);
        await free();
        console.log(event,"paused, disconnected and resumed without monitoring");
        await click("Connect monitor");await wait(/Extensions menu/);await pair();await wait(/work.*study/);
      }
    }
    if(process.argv.includes("--host-exit")){
      // Kill only our own isolated probe. The native host must drop its pipe and exit.
      child.kill();
      await free();
      await until(()=>child.exitCode!==null||child.signalCode!==null,"probe exit");
      console.log("Abrupt WebView host exit released the Chrome native port");
      return;
    }
    await chrome.close();
    await wait(/Monitoring off/);
    console.log("Stop, reconnect, reload without auto-resume and Chrome exit passed");
  }finally{
    if(browser)await browser.close();
    if(child&&child.exitCode===null)child.kill();
    await chrome.close();
  }
}
main().catch(e=>{console.error(e);process.exitCode=1}).finally(()=>{
  for(const key of keys)exec("reg.exe","delete",key,"/f");
});
