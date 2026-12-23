import type {RecordV1} from "./import-model";
import type {Task} from "./planner";

const tool=/\b(?:gen\s*ai|ai|artificial intelligence|chatgpt|copilot|claude|gemini|llms?|large language models?)\b/i;
const restriction=/\b(?:not (?:to |be )?(?:allow\w*|permi\w*|authori[sz]ed|use\w*|employ\w*|utili[sz]\w*)|cannot (?:use|be used)|can['\u2019]t use|prohibited|prohibition|forbidden|banned|disallowed|unauthori[sz]ed|without (?:using |the (?:use|assistance) of )?(?:generative )?(?:ai|genai|chatgpt|llms?)|no (?:use of )?(?:generative )?(?:ai|genai|chatgpt|llms?)|(?:avoid|refrain from) using|only (?:be )?(?:used|permitted|allowed)|may only use|restricted to|restrict(?:ed)?\s+(?:generative\s+)?ai\s+(?:use|usage)\s+to|(?:use|using)\s+(?:generative\s+)?ai\s+only\s+for|(?:ai|chatgpt|copilot|gemini)\s+(?:use\s+)?(?:is\s+)?limited\s+to)\b/i;

// This preference affects draft generation only. Never rewrite the saved source.
export function aiRestriction(text:string){
  const value=text.replace(/\s+/g," ").trim();
  return tool.test(value) && restriction.test(value) &&
    !/\b(?:declare|disclos\w*|acknowledge\w*|cite|citation|attribution)\b/i.test(value);
}

export function filterNotice(text:string){
  const chunks=text.split(/(?<=[.!?;])(?=\s)|(?<=\n)(?=\s*(?:[-\u2022]|\d+[.)]\s|Submit\b|Upload\b|Declare\b|Include\b))/);
  return chunks.map(sentence=>{
    const clauses=sentence.split(/(?:,\s*|\s+(?:and|but)\s+)(?=(?:(?:you|students) (?:must |may )?)?(?:submit|upload|include|provide|write|attach|declare|disclose|acknowledge|do not|must not|no|use of|generative ai|ai)\b)/i);
    if(!clauses.some(aiRestriction)) return sentence;
    return "\n"+clauses.filter(clause=>!aiRestriction(clause)).join("\n")+"\n";
  }).join("");
}

export function planningCopy(r:RecordV1,hide:boolean):RecordV1 {
  if(!hide) return r;
  return {...r,brief:{...r.brief,text:filterNotice(r.brief.text)},
    rubric:{...r.rubric,text:filterNotice(r.rubric.text)},
    criteria:r.criteria.filter(c=>!aiRestriction(c.label))};
}

// Contact details, optional procedures and policy reminders stay in the
// original notice. Keep assessed criteria and explicit submission actions.
export function referenceOnly(t:Task) {
  if(t.source!=="brief" || t.score!==null) return false;
  const label=t.label.replace(/^(?:verify|complete)\s*·\s*/i,"").replace(/\s+/g," ").trim();
  if(/\b(?:must (?:contact|email|attend)|mandatory|submit via|submission portal|acknowledge|disclos\w*|declar\w*)\b/i.test(t.quote)) return false;
  return /^(?:check (?:your )?email for .*questions|contact (?:your |the )?tutor for .*quer|prohibit group submissions|consult .*contact details|limit collaboration|avoid copying code|apply .*late (?:submission )?penalt|request (?:an )?extension|review notation definitions|group submissions are not permitted|do not copy code|if you (?:need|require) an extension|.*standard late submission penalty)/i.test(label);
}

export function visibleTasks(tasks:Task[],hide:boolean) {
  const kept=tasks.filter(t=>!referenceOnly(t) && (!hide || (!aiRestriction(t.label) && !aiRestriction(t.quote))));
  const ids=new Set(kept.map(t=>t.id));
  return kept.map(t=>({...t,after:t.after.filter(id=>ids.has(id))}));
}
