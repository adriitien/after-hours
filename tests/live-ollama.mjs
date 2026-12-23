import { analyse, model } from "../app/local-analysis.ts";
import { validate } from "../app/planner.ts";

const example = {
  brief: {text:"Implement A* search. Submit a PDF report. Maximum 500 words."},
  rubric: {text:"Search correctness 10 marks. Report clarity 5 marks."},
  criteria: [], unit:"marks", due:""
};
console.log("Running local sample. Waiting for the model (up to six minutes)...");
const started = Date.now();
try {
  const tasks = await analyse(example, AbortSignal.timeout(360000),undefined,undefined,"full",console.warn);
  console.table(tasks.map(({kind,score,label,quote,provenance,originalLabel})=>({origin:provenance??(originalLabel?"split":"AI"),kind,score,label,quote})));
  console.log("Rule additions or corrections:",tasks.filter(t=>t.provenance==="rule").length);
  const issue = validate(tasks, example);
  if (issue) throw Error(issue);
  const expected = [
    ["brief","A*","requirement",null],
    ["brief","PDF","deliverable",null],
    ["brief","500","constraint",null],
    ["rubric","Search correctness","criterion",10],
    ["rubric","Report clarity","criterion",5]
  ];
  for(const [source,phrase,kind,score] of expected) {
    const found=tasks.filter(t=>t.source===source && t.quote.includes(phrase));
    if(found.length!==1 || found[0].kind!==kind || found[0].score!==score)
      throw Error("Expected one "+kind+" with correct weight for "+phrase);
  }
  if(tasks.length!==expected.length) throw Error("Unexpected extra checkpoints");
  console.log(model, "passed the combined planner coverage check in", (Date.now()-started)/1000, "seconds");
} catch (err) {
  console.error(model, err.message, err.cause?.code ?? "");
  process.exitCode = 1;
}
