import {context} from "./context.js";
let owner;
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
          signal={source:"other",match:0};
          try{
            const win=await chrome.windows.getLastFocused();
            if(win.focused && !win.incognito && win.type==="normal"){
              const [tab]=await chrome.tabs.query({active:true,windowId:win.id});
              signal=context(tab,terms,approved,excluded);
            }
          }catch{}
        }
        if(owner===port && current===seq)port.postMessage({type:"sample",...signal});
      });
      host.postMessage({type:"start"});
    }else if(msg.type==="ack" && host){
      host.postMessage({type:"ack",clear:msg.clear===true,remind:msg.remind===true,minutes:Math.max(0,Math.floor(msg.minutes))});
    }
  });
});
