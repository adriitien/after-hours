if(["http://localhost:3000","http://127.0.0.1:3000"].includes(location.origin)){
  let port;
  function stop(){port?.disconnect();port=null}
  window.addEventListener("pagehide",stop);
  window.addEventListener("message",event=>{
    if(event.source!==window || event.origin!==location.origin || event.data?.channel!=="after-hours-request")return;
    const msg=event.data;
    if(msg.type==="stop")return stop();
    if(msg.type==="start"){
      stop();
      const current=port=chrome.runtime.connect({name:"focus"});
      const send=data=>window.postMessage({...data,channel:"after-hours-response",id:msg.id},location.origin);
      port.onMessage.addListener(send);
      port.onDisconnect.addListener(()=>{
        void chrome.runtime.lastError;
        if(current===port){port=null;send({type:"offline"})}
      });
    }
    port?.postMessage(msg);
  });
}
