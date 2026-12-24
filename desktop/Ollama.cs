using System;
using System.Collections;
using System.Diagnostics;
using System.IO;
using System.Net.Http;
using System.Text;
using System.Threading;
using System.Threading.Tasks;
using System.Web.Script.Serialization;
using Microsoft.Web.WebView2.Core;
using Map = System.Collections.Generic.Dictionary<string,object>;

sealed class Ollama : IDisposable {
    internal const string Model="qwen3.5:4b-q4_K_M";
    const string Result="after-hours-ai-result";
    readonly int port;
    readonly HttpClient http;
    readonly JavaScriptSerializer json=new JavaScriptSerializer{MaxJsonLength=2097152};
    readonly System.Windows.Forms.Timer idle=new System.Windows.Forms.Timer();
    OllamaProcess owned;
    CancellationTokenSource pending;
    bool closed;
    string current;
    int page;

    internal Ollama(int port=11434,int idleMs=120000) {
        this.port=port;
        http=new HttpClient(new HttpClientHandler{UseProxy=false,UseCookies=false,AllowAutoRedirect=false}){
            Timeout=TimeSpan.FromMinutes(6),MaxResponseContentBufferSize=2097152
        };
        idle.Interval=idleMs;
        idle.Tick+=(s,e)=>StopOwned();
    }

    internal void Attach(CoreWebView2 core,string document) {
        core.NavigationStarting+=(s,e)=>{page++;Cancel();};
        core.ProcessFailed+=(s,e)=>{page++;Cancel();};
        core.WebMessageReceived+=async (s,e)=>{
            if(closed || e.Source!=document)return;
            var raw=e.WebMessageAsJson;
            if(raw.Length>512000)return;
            Request req;
            try{req=json.Deserialize<Request>(raw);}catch{return;}
            Guid id;
            if(req==null || req.channel!="after-hours-ai" || !Guid.TryParse(req.id,out id))return;
            if(req.action=="cancel"){if(req.id==current)Cancel();return;}
            int generation=page;
            object reply;
            try{
                if(req.action!="chat" && req.action!="check")return;
                reply=await Run(req.id,req.action=="chat"?req.body:null,req.auto && req.action=="chat");
            }catch(Exception ex){
                string error=ex is InvalidOperationException ? ex.Message :
                    ex is OperationCanceledException ? "Local AI cancelled or timed out. Your saved work is unchanged." :
                    "Could not reach local Ollama. Check that it is running and try again.";
                reply=new {channel=Result,id=req.id,error};
            }
            if(!closed && generation==page){
                try{core.PostWebMessageAsJson(json.Serialize(reply));}
                catch(InvalidOperationException){ /* Window closed during response. */ }
            }
        };
    }

    public class Request {
        public string channel {get;set;}
        public string id {get;set;}
        public string action {get;set;}
        public string body {get;set;}
        public bool auto {get;set;}
    }

    static void Require(bool ok){
        if(!ok)throw new InvalidOperationException("Invalid local AI request or response.");
    }

    // Reconstruct a bounded text-only request. Never forward arbitrary API
    // options, tools, URLs, image data, model names or executable arguments.
    internal Map Chat(string body){
        try {
            Require(body.Length<=240000);
            var request=json.Deserialize<Map>(body);
            Require((string)request["model"]==Model);
            var messages=(IList)request["messages"];
            Require(messages.Count==2);
            var prompt=(Map)messages[0];
            var input=(Map)messages[1];
            Require((string)prompt["role"]=="system" && (string)input["role"]=="user");
            Require(prompt["content"] is string && input["content"] is string);
            var format=(Map)request["format"];
            Require((string)format["type"]=="object" && format["properties"] is Map);
            var options=(Map)request["options"];
            int context=(int)options["num_ctx"],limit=(int)options["num_predict"];
            Require((context==4096 || context==8192) && limit>0 && limit<=2400);
            return new Map{
                {"model",Model},{"stream",false},{"think",false},{"format",format},
                {"options",new {temperature=0,num_ctx=context,num_predict=limit}},
                {"messages",new[]{new {role="system",content=(string)prompt["content"]},
                                  new {role="user",content=(string)input["content"]}}}
            };
        }catch{throw new InvalidOperationException("Invalid desktop AI request.");}
    }

    internal static bool HasModel(Map tags){
        object value;
        if(!tags.TryGetValue("models",out value) || !(value is IList))return false;
        foreach(var item in (IList)value){
            var m=item as Map;
            if(m!=null && m.ContainsKey("name") && m.ContainsKey("size") &&
                String.Equals(m["name"] as string,Model,StringComparison.OrdinalIgnoreCase) &&
                Convert.ToInt64(m["size"])>1000000000L)return true;
        }
        return false;
    }

    async Task<Map> Send(int endpoint,int pid,Map body,CancellationToken token){
        token.ThrowIfCancellationRequested();
        if(pid<=0 || OllamaProcess.Listener(endpoint)!=pid)
            throw new InvalidOperationException("Ollama changed while connecting. Retry the request.");
        var address="http://127.0.0.1:"+endpoint+"/api/"+(body==null?"tags":"chat");
        using(var request=new HttpRequestMessage(body==null?HttpMethod.Get:HttpMethod.Post,address)){
            if(body!=null)request.Content=new StringContent(json.Serialize(body),Encoding.UTF8,"application/json");
            using(var response=await http.SendAsync(request,token)){
                if(!response.IsSuccessStatusCode)
                    throw new InvalidOperationException(body==null?"Cannot list local models. Check Ollama.":
                        "Local inference failed. Check Ollama and available memory.");
                return json.Deserialize<Map>(await response.Content.ReadAsStringAsync());
            }
        }
    }

    async Task Start(CancellationToken token){
        token.ThrowIfCancellationRequested();
        owned=new OllamaProcess();
        try{
            for(int i=0;i<60;i++){
                token.ThrowIfCancellationRequested();
                if(owned.Exited)break;
                int listener=OllamaProcess.Listener(owned.Port);
                if(listener==owned.Id)return;
                if(listener!=0)break;
                await Task.Delay(250,token);
            }
            throw new InvalidOperationException("The private Ollama service did not start. Start Ollama manually.");
        }catch{StopOwned();throw;}
    }

    internal async Task<object> Run(string id,string body,bool auto){
        if(closed || pending!=null)throw new InvalidOperationException("Local AI is busy. Wait for the current request.");
        var chat=body==null?null:Chat(body);
        current=id;
        pending=new CancellationTokenSource(TimeSpan.FromMinutes(6));
        var token=pending.Token;
        if(chat!=null)idle.Stop();
        try{
            if(owned!=null && owned.Exited)StopOwned();
            bool launched=false;
            int pid=OllamaProcess.Listener(port);
            if(pid!=0){
                using(var server=Process.GetProcessById(pid)){
                    if(!String.Equals(server.ProcessName,"ollama",StringComparison.OrdinalIgnoreCase))
                        throw new InvalidOperationException("A different app is using the Ollama port. No text was sent.");
                }
            }else if(owned==null){
                if(!auto || chat==null){
                    string info=File.Exists(OllamaProcess.Executable)?
                        "Ollama is stopped. Start it manually or enable on-demand startup under Local AI.":
                        "Ollama is unavailable. Install it locally or start it manually.";
                    if(chat!=null)throw new InvalidOperationException(info);
                    return new {channel=Result,id,status=info};
                }
                await Start(token);
                launched=true;
            }
            token.ThrowIfCancellationRequested();
            bool own=pid==0;
            int endpoint=own?owned.Port:port;
            if(own)pid=owned.Id;
            Map tags;
            using(var probe=CancellationTokenSource.CreateLinkedTokenSource(token)){
                // A cold server binds before hardware discovery finishes.
                probe.CancelAfter(launched?30000:6000);
                tags=await Send(endpoint,pid,null,probe.Token);
            }
            if(!HasModel(tags))throw new InvalidOperationException("Install "+Model+" locally in Ollama first.");
            if(chat==null)return new {channel=Result,id,status=Model+" is ready on "+
                (own?"the After Hours service.":"your existing Ollama service.")};
            // Do not apply the planner's unload request to a shared service.
            if(own)chat["keep_alive"]="2m";
            var result=await Send(endpoint,pid,chat,token);
            var message=(Map)result["message"];
            var content=message["content"] as string;
            Require(!String.IsNullOrEmpty(content) && content.Length<=262144);
            return new {channel=Result,id,content,reason=result.ContainsKey("done_reason")?result["done_reason"]:null};
        }finally{
            pending.Dispose();
            pending=null;
            current=null;
            if(!closed && owned!=null && chat!=null)idle.Start();
        }
    }

    internal void Cancel(){if(pending!=null)pending.Cancel();}
    void StopOwned(){
        idle.Stop();
        if(owned!=null){owned.Dispose();owned=null;}
    }
    public void Dispose(){
        if(closed)return;
        closed=true;
        Cancel();
        StopOwned();
        idle.Dispose();
        http.Dispose();
    }
}
