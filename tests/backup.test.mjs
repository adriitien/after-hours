import test from "node:test";
import assert from "node:assert/strict";
import {fixture} from "./backup-fixture.mjs";
import {serialize,parseBackup,forRestore,validate} from "../app/backup.ts";

test("round trip includes explicit undefined fields, compound keys, cross-assignment attempts and analytics",async()=>{
  const b=fixture();
  const file=await serialize(b);
  assert.deepStrictEqual(await parseBackup(file),b);
  assert.deepStrictEqual(forRestore(b),b.data);
  assert.equal(b.data.doors[0][1].focus.history[0].earned,900000);
});
test("damage, unknown versions and truncated files are refused",async()=>{
  const file=await serialize(fixture());
  for(const bad of [file.slice(0,-2),file.replace("Algorithms","Changed"),"{}",file.replace('"version":1','"version":2')])
    await assert.rejects(parseBackup(bad));
});
test("unrelated local keys, duplicates, broken references and invalid monitoring are refused",()=>{
  for(const corrupt of [
    d=>d.local.push(["after-hours-control","x"]),
    d=>d.local.push(["other-site","x"]),
    d=>d.local.push(d.local[0]),
    d=>d.local[0][1]='[{"end":-1}]',
    d=>d.local[1][1]="null",
    d=>d.reviews.shift(),
    d=>d.learning[2][1][0].session="missing",
    d=>d.learning[0][1].shift(),
    d=>d.doors[0][1].revision=0,
    d=>d.doors[0][1].plan={}
  ]){
    const {data}=fixture();corrupt(data);
    assert.throws(()=>validate(data));
  }
});
test("running sessions pause at capture time without changing the archive or source",()=>{
  const b=fixture(),active=b.data.doors[0][1].focus.active;
  active.since=918000;
  const r=forRestore(b).doors[0][1].focus.active;
  assert.equal(r.since,null);assert.equal(r.banked,8000);
  assert.equal(active.since,918000);assert.equal(active.banked,6000);
});
test("unsupported values never silently disappear",async()=>{
  for(const value of [Infinity,NaN,new Date(),new Set(),{$afterHoursValue:"undefined"}]){
    const b=fixture();b.data.doors[0][1].unexpected=value;
    await assert.rejects(serialize(b));
  }
});
