// Native messaging framing check. Never send "start" or collect user activity.
const {spawn,spawnSync}=require("node:child_process");
const assert=require("node:assert/strict");
const exe=require("node:path").resolve("monitor/bin/Focus.exe");
const probe=spawnSync(exe,["--probe"],{windowsHide:true,encoding:"utf8"});
assert.equal(probe.status,0);
console.log(probe.stdout.trim());
const child=spawn(exe,[],{windowsHide:true});
const watchdog=setTimeout(()=>{child.kill();throw Error("Native response timed out")},8000);
let bytes=Buffer.alloc(0);
child.stdout.on("data",chunk=>{
 bytes=Buffer.concat([bytes,chunk]);
 if(bytes.length<4 || bytes.length<4+bytes.readUInt32LE())return;
 assert.deepEqual(JSON.parse(bytes.subarray(4).toString()),{type:"pong"});
 child.stdin.end();
});
child.on("exit",code=>{
 clearTimeout(watchdog);
 assert.equal(code,0);
 assert.equal(bytes.length,4+bytes.readUInt32LE());
 console.log("Native framing, ping and disconnect passed");
});
const body=Buffer.from(JSON.stringify({type:"ping"}));
const header=Buffer.alloc(4);
header.writeUInt32LE(body.length);
child.stdin.write(Buffer.concat([header,body]));
