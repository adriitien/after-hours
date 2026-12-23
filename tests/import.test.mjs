import test from "node:test";
import assert from "node:assert/strict";
import {emptyDraft, issues, editSection, prepare, totalWarning} from "../app/import-model.ts";

function reviewed() {
  const d = emptyDraft();
  d.title = " Essay ";
  d.brief.text = "Write";
  d.rubric.text = "Clarity";
  d.brief.reviewed = d.rubric.reviewed = true;
  return d;
}

test("both sections need content and independent review", () => {
  assert.equal(issues(emptyDraft()).length, 3);
  const d = editSection(reviewed(), "brief", {text:"Changed"});
  assert.equal(d.rubric.reviewed,true);
  assert.equal(d.brief.reviewed,false);
  assert.throws(() => prepare(d,"logic-study",null,false));
  d.brief.reviewed = true;
  d.brief.text = " ";
  assert.ok(issues(d).length);
});

test("marks and page references validate without assuming missing scores", () => {
  const d = reviewed();
  d.unit = "%";
  d.rubric.pages = [2];
  d.criteria = [{label:"Clarity",score:"",page:"1"}];
  assert.ok(issues(d).length);
  assert.match(totalWarning(d),/missing/);
  d.criteria[0].page = "2";
  d.criteria[0].score = "90";
  assert.equal(issues(d).length,0);
  assert.match(totalWarning(d),/90 of 100/);
  d.criteria[0].score = "100";
  assert.equal(totalWarning(d),"");
});

test("edits preserve identity, replacement changes it and snapshots are independent", () => {
  const d = reviewed();
  const first = prepare(d,"logic-study",null,false);
  d.brief.text = "Updated";
  const edit = prepare(d,"logic-study",first,false);
  assert.equal(first.title,"Essay");
  assert.equal(first.brief.text,"Write");
  assert.equal(first.id,edit.id);
  assert.equal(edit.revision,2);
  assert.notEqual(prepare(d,"logic-study",edit,true).id,edit.id);
});
