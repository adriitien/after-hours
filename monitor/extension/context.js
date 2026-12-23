// Only categorical signals leave the extension. Do not log tab objects.
export function context(tab,terms,approved=[],excluded=[]){
  const unknown={source:"other",match:0};
  if(!tab?.active || tab.incognito || tab.pendingUrl)return unknown;
  let url;
  try{url=new URL(tab.url)}catch{return unknown}
  const host=url.hostname;
  if(!/^https?:$/.test(url.protocol))return unknown;
  if(["localhost","127.0.0.1"].includes(host))return url.port==="3000"?{source:"study",match:0}:unknown;
  if(excluded.includes(host))return unknown;
  if(/bank|health|medical|patient|mygov|paypal|password|account|login|mail|outlook|wallet|auth|payment|finance|insurance|messenger|whatsapp|private|vault/i.test(host))return unknown;
  if(approved.includes(host))return {source:"approved",match:0};
  const source=/(^|\.)(instagram\.com|facebook\.com|tiktok\.com|x\.com|reddit\.com|twitch\.tv)$/.test(host)?"social":
    /(^|\.)(youtube\.com|youtu\.be|vimeo\.com)$/.test(host)?"video":
    /(^|\.)(github\.com|stackoverflow\.com|python\.org|wikipedia\.org|unsw\.edu\.au|developer\.mozilla\.org)$/.test(host)?"reference":"web";
  const words=new Set((tab.title??"").slice(0,300).toLowerCase().match(/[a-z0-9]{3,}|a\*/g)??[]);
  const match=Math.min(2,terms.filter(t=>words.has(t)).length);
  if(!match && source==="video" && ["highlights","prank","gameplay","shorts"].some(w=>words.has(w))){
    return {source:"entertainment",match:0};
  }
  return {source,match};
}
