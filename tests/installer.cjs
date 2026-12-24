// Separate installer ID, shortcut names, registry keys, program folder and test WebView profile.
const {execFileSync}=require("node:child_process");
const path=require("node:path");
const assert=require("node:assert/strict");
const {webview}=require("../desktop/probe.cjs");
const {raw,select,click}=require("./desktop-backup.cjs");
const assets=path.join(process.env.LOCALAPPDATA,"Programs","After Hours QA","www");
function stage(name){
  execFileSync("powershell.exe",["-NoProfile","-File",path.resolve("tests/installer-stage.ps1"),name],
    {stdio:"inherit",windowsHide:true,timeout:180000});
}
(async()=>{
  const {fixture}=await import("./backup-fixture.mjs");
  const {serialize}=await import("../app/backup.ts");
  const original=fixture();
  const file=await serialize(original);
  stage("install");
  await webview(false,async p=>{
    await click(p,"Backup and restore");
    await select(p,file);
    await click(p,"Restore backup");
    await p.getByText(/Restore verified/).waitFor();
    assert.deepStrictEqual(await raw(p),original.data);
  },assets);
  for(const name of ["upgrade","failure","rollback","reinstall"]){
    stage(name);
    await webview(true,async p=>{
      await p.locator(".door.preview").filter({hasText:"Algorithms"}).waitFor();
      assert.deepStrictEqual(await raw(p),original.data);
      console.log("All synthetic profile keys and values verified after",name);
    },assets);
  }
  stage("cleanup");
})().catch(e=>{console.error(e);process.exitCode=1});
