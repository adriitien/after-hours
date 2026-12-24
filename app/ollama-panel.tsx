import {useEffect,useState} from "react";
import {desktop} from "./desktop-session";
import {autoKey,checkOllama,model,onDemand} from "./ollama";

export function OllamaPanel(){
  const [enabled,setEnabled]=useState<boolean>();
  const [status,setStatus]=useState("");
  const [checking,setChecking]=useState(false);
  useEffect(()=>{if(desktop())setEnabled(onDemand())},[]);
  if(enabled===undefined)return null;
  async function check(){
    setChecking(true);
    try{setStatus(await checkOllama())}
    catch(e){setStatus(e instanceof Error?e.message:"Unable to check Ollama.")}
    finally{setChecking(false)}
  }
  return <details className="local-ai">
    <summary>Local AI</summary>
    <p>Planning, reviews and tutoring use <code>{model}</code> on this computer. Checking availability won’t start Ollama or load the model.</p>
    <label><input type="checkbox" checked={enabled} onChange={e=>{
      const next=e.target.checked;
      try{localStorage.setItem(autoKey,String(next));setEnabled(next);setStatus("")}
      catch{setStatus("Could not save the startup preference.")}
    }}/> Start Ollama when I request AI and it isn’t running</label>
    <p>After Hours closes its own copy after two idle minutes or on Quit. An existing Ollama service keeps its own settings. Models are never downloaded automatically.</p>
    <button className="action" disabled={checking} onClick={check}>{checking?"Checking…":"Check availability"}</button>
    {status&&<p role="status">{status}</p>}
  </details>;
}
