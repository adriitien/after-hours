import {generate,evaluate} from "../app/tutor-ai.ts";
import assert from "node:assert/strict";
const signal=new AbortController().signal;
const rows=[{where:"Session",text:"Practised safe division. Explain how empty input avoids division by zero."},{where:"mean.py",text:"def mean(xs):\n    if not xs: return 0\n    return sum(xs)/len(xs)"}];
console.time("question");
const c=await generate(rows,"Why does mean([]) return zero without division?","Recall",signal);
console.log(c); console.timeEnd("question");
const fixed={...c,evidence:rows[1],question:"Why does mean([]) avoid division by zero?",answer:"The empty list triggers the early return of zero before division."};
const grades=[];
for(const reply of ["It divides by zero first and throws an exception.","An empty list is falsy so it returns 0 before reaching the division."]){
 console.time("grade");const result=await evaluate(fixed,reply,false,signal);console.log(result);console.timeEnd("grade");grades.push(result.grade);
}
assert.deepEqual(grades,["incorrect","correct"]);
assert.equal(c.evidence.where,"mean.py");
const {explain}=await import("../app/tutor-ai.ts");
console.log(await explain(rows,"Why does the guard come first?",signal));
