import {review,split} from "../app/reviewer.ts";
import assert from "node:assert/strict";
const t={id:"criterion-0",label:"Handle empty lists",score:"4"};
const result=await review({brief:{text:"Return zero for an empty list."},rubric:{text:"Handle empty lists correctly."}},
  {sources:split("mean.py","def mean(items):\n    return sum(items)/len(items)"),context:""},t,new AbortController().signal);
console.log(result);
assert.ok(["partial","likely issue"].includes(result.status));
assert.match(result.reason,/zero|divis/i);
const corrected=await review({brief:{text:"Return zero for an empty list."},rubric:{text:"Handle empty lists correctly."}},
  {sources:split("mean.py","def mean(items):\n    if not items: return 0\n    return sum(items)/len(items)"),context:""},t,new AbortController().signal);
console.log(corrected);
assert.equal(corrected.status,"supported");
