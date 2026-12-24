import {desktop} from "./desktop-session.ts";

export const model="qwen3.5:4b-q4_K_M";
export const autoKey="after-hours.desktop-ollama-on-demand";
const api="http://127.0.0.1:11434/api/";

export function onDemand(){
  try{return !!desktop() && localStorage.getItem(autoKey)==="true"}catch{return false}
}

type Reply={channel:string;id:string;error?:string;status:string;content?:string;reason?:string};

// The native host receives no URL, command, file path or additional HTTP headers.
function request(action:"check"|"chat",signal:AbortSignal,body?:string){
  const bridge=desktop();
  if(!bridge)throw Error("Desktop connection unavailable.");
  signal.throwIfAborted();
  const id=crypto.randomUUID();
  return new Promise<Reply>((resolve,reject)=>{
    function cleanup(){
      signal.removeEventListener("abort",abort);
      bridge!.removeEventListener("message",receive);
    }
    function abort(){
      cleanup();
      reject(signal.reason);
      bridge!.postMessage({channel:"after-hours-ai",action:"cancel",id});
    }
    function receive(event:Event){
      const data=(event as MessageEvent<Reply>).data;
      if(data?.channel!=="after-hours-ai-result"||data.id!==id)return;
      cleanup();
      if(data.error)reject(Error(data.error));
      else resolve(data);
    }
    signal.addEventListener("abort",abort,{once:true});
    bridge.addEventListener("message",receive);
    try{
      bridge.postMessage({channel:"after-hours-ai",id,action,body,auto:action==="chat"&&onDemand()});
    }catch(e){cleanup();reject(e)}
  });
}

export async function checkOllama(){
  return (await request("check",AbortSignal.timeout(10000))).status;
}

export async function checkBrowserModel(options:RequestInit){
  if(desktop())return; // Native chat validates local availability immediately before inference.
  const tags=await fetch(api+"tags",options);
  if(!tags.ok||!(await tags.json()).models.some((m:{name:string;size:number})=>
    m.name.toLowerCase()===model.toLowerCase()&&m.size>1e9))
    throw Error("Install "+model+" locally in Ollama first.");
}

export async function localChat(options:RequestInit & {signal:AbortSignal;body:string}){
  if(!desktop())return fetch(api+"chat",options);
  const result=await request("chat",options.signal,options.body);
  return Response.json({message:{content:result.content},done_reason:result.reason});
}
