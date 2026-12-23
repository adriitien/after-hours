const {spawn,execFileSync}=require("node:child_process");
const path=require("node:path");
const assert=require("node:assert/strict");
const exe=path.resolve("monitor/bin/ReminderCheck.exe");
execFileSync(path.join(process.env.WINDIR,"Microsoft.NET/Framework64/v4.0.30319/csc.exe"),
  ["/nologo","/out:"+exe,path.resolve("tests/ReminderCheck.cs")],{stdio:"inherit",windowsHide:true});
async function run(name,expected){
  const child=spawn(exe,[path.resolve("monitor/bin/Focus.exe"),name],{windowsHide:true,timeout:20000});
  const chunks=[],messages=[];
  let status="";
  child.stderr.on("data",b=>status+=b);
  child.stdout.on("data",b=>chunks.push(b));
  const code=await new Promise((resolve,reject)=>{child.on("error",reject);child.on("close",resolve)});
  assert.equal(code,0,status);
  assert.ok(status.includes("PASS "+name),status);
  const buf=Buffer.concat(chunks);
  for(let i=0;i<buf.length;){
    let n=buf.readUInt32LE(i);i+=4;
    messages.push(JSON.parse(buf.subarray(i,i+n)).type);i+=n;
  }
  assert.deepEqual(messages,expected);
  console.log(status.trim(),messages);
}
(async()=>{
 await run("card",["research","pause"]);
 await run("Pause session",["pause"]);
 await run("Stop monitoring",[]);
 await run("watchdog",[]);
})().catch(e=>{console.error(e);process.exitCode=1});
