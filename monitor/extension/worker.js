import {context} from "./context.js";
let owner;

async function classifyTab(terms,approved,excluded){
  try{
    const win=await chrome.windows.getLastFocused();
    if(win.focused && !win.incognito && win.type==="normal"){
      const [tab]=await chrome.tabs.query({active:true,windowId:win.id});
      return context(tab,terms,approved,excluded);
    }
  }catch{}
  return {source:"other",match:0};
}

// Only a toolbar action can pair. No startup listener or website-accessible API.
export function pairDesktop(){
  if(owner)return;
  const port=owner=chrome.runtime.connectNative("local.after_hours.desktop");
  let settings,seq=0;
  // An older installed companion may ignore the desktop handshake.
  const timeout=setTimeout(()=>{
    if(owner===port && !settings){owner=null;port.disconnect()}
  },10000);
  port.onDisconnect.addListener(()=>{
    clearTimeout(timeout);
    void chrome.runtime.lastError;
    if(owner===port)owner=null;
  });
  port.onMessage.addListener(async data=>{
    if(owner!==port)return;
    if(data.type==="preferences"){clearTimeout(timeout);settings=data.settings;return}
    if(!settings || data.type!=="sample" || data.source!=="chrome")return;
    const current=++seq;
    const signal=await classifyTab(settings.terms,settings.approved,settings.excluded);
    if(owner===port && seq===current)port.postMessage({type:"signal",...signal});
  });
  port.postMessage({type:"desktop"});
}
chrome.action.onClicked.addListener(pairDesktop);
chrome.runtime.onConnect.addListener(port=>{
  if(port.name!=="focus" || !["http://localhost:3000","http://127.0.0.1:3000"].includes(port.sender?.origin) ||
    port.sender?.frameId!==0 || owner){port.disconnect();return}
  owner=port;
  let host,approved=[],excluded=[],terms=[],seq=0;
  function close(){
    if(owner!==port)return;
    owner=null;
    host?.disconnect();
    port.disconnect();
  }
  port.onDisconnect.addListener(close);
  port.onMessage.addListener(msg=>{
    if(msg.type==="start" && !host){
      approved=msg.approved??[];
      excluded=msg.excluded??[];
      terms=msg.terms.slice(0,48);
      host=chrome.runtime.connectNative("local.after_hours.focus");
      host.onDisconnect.addListener(()=>{void chrome.runtime.lastError;close()});
      host.onMessage.addListener(async data=>{
        if(owner!==port)return;
        if(data.type!=="sample"){port.postMessage(data);return}
        const current=++seq;
        let signal={source:data.source,match:0};
        if(data.source==="chrome"){
          signal=await classifyTab(terms,approved,excluded);
        }
        if(owner===port && current===seq)port.postMessage({type:"sample",...signal});
      });
      host.postMessage({type:"start"});
    }else if(msg.type==="ack" && host){
      host.postMessage({type:"ack",clear:msg.clear===true,remind:msg.remind===true,minutes:Math.max(0,Math.floor(msg.minutes))});
    }
  });
});
