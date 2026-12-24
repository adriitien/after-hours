// Compile against the release service. Use an unoccupied test endpoint and
// an empty temporary model directory, never changing the default server.
using System;
using System.Diagnostics;
using System.IO;
using System.Net;
using System.Net.Sockets;
using System.Reflection;
using System.Threading.Tasks;
using System.Windows.Forms;
using System.Web.Script.Serialization;

class OllamaCheck {
    const string Body=@"{""model"":""qwen3.5:4b-q4_K_M"",""stream"":true,""keep_alive"":0,
      ""tools"":[{}],""messages"":[{""role"":""system"",""content"":""Test""},{""role"":""user"",""content"":""Test""}],
      ""format"":{""type"":""object"",""properties"":{}},""options"":{""num_ctx"":4096,""num_predict"":20}}";
    static void Check(bool ok,string message){if(!ok)throw new Exception(message);}
    static OllamaProcess Owned(Ollama service){
        return (OllamaProcess)typeof(Ollama).GetField("owned",BindingFlags.NonPublic|BindingFlags.Instance).GetValue(service);
    }
    static async Task Fails(Task<object> task,string reason){
        try {await task;}
        catch(InvalidOperationException ex){
            if(ex.Message.Contains(reason))return;
            throw;
        }
        throw new Exception("Expected failure: "+reason);
    }
    static async Task Test(){
        var existing=OllamaProcess.Listener(11434);
        var listener=new TcpListener(IPAddress.Loopback,0);
        listener.Start();
        int port=((IPEndPoint)listener.LocalEndpoint).Port;
        try{
            using(var service=new Ollama(port,1300)){
                await Fails(service.Run("a",Body,true),"different app");
                Check(!listener.Pending() && Owned(service)==null,"Unexpected text or startup");
                var clean=service.Chat(Body);
                Check(!clean.ContainsKey("tools") && !clean.ContainsKey("keep_alive") && !(bool)clean["stream"],"Unexpected forwarded option");
                await Fails(service.Run("b",Body.Replace("4096","99999"),true),"Invalid desktop");
                await Fails(service.Run("c",Body.Replace("qwen3.5","other"),true),"Invalid desktop");
            }
        }finally{listener.Stop();}
        Console.WriteLine("Conflicting listener rejected and unsafe request options filtered");
        var folder=Path.Combine(Path.GetTempPath(),"ah76-"+Guid.NewGuid());
        Directory.CreateDirectory(folder);
        Environment.SetEnvironmentVariable("OLLAMA_MODELS",folder);
        using(var service=new Ollama(port,1300)){
            var info=new JavaScriptSerializer().Serialize(await service.Run("s",null,true));
            Check(info.Contains("stopped") && Owned(service)==null,"Check started a service");
            await Fails(service.Run("off",Body,false),"stopped");
            Check(Owned(service)==null,"Automatic startup default");
            Console.WriteLine("No startup on status check or disabled preference");
            var first=service.Run("first",Body,true);
            await Fails(service.Run("second",Body,true),"busy");
            await Fails(first,"Install qwen");
            var managed=Owned(service);
            Check(managed!=null && !managed.Exited && managed.Port!=11434,"Missing private service");
            using(var child=Process.GetProcessById(managed.Id)){
                Check(OllamaProcess.Listener(managed.Port)==child.Id,"Wrong private service");
                await Task.Delay(2500);
                Check(Owned(service)==null && child.WaitForExit(5000),"Idle service still active");
            }
            Console.WriteLine("Private Ollama started, missing model detected, overlapping request refused, idle cleanup passed");
            var cancelled=service.Run("cancel",Body,true);
            service.Cancel();
            try{await cancelled;throw new Exception("Cancellation not honoured");}catch(OperationCanceledException){}
            Check(Owned(service)==null,"Cancelled startup left a process");
            Console.WriteLine("Cancellation during startup passed");
            await Fails(service.Run("quit",Body,true),"Install qwen");
            using(var child=Process.GetProcessById(Owned(service).Id)){
                service.Dispose();
                Check(child.WaitForExit(5000),"Service outlived disposal");
            }
        }
        Check(OllamaProcess.Listener(11434)==existing,"Default listener changed");
        Console.WriteLine("Quit cleaned up only the owned service. Original PID: "+existing);
    }
    [STAThread] static int Main(){
        int result=1;
        var timer=new Timer{Interval=100};
        timer.Tick+=async(s,e)=>{
            timer.Stop();
            try{await Test();result=0;}
            catch(Exception ex){Console.Error.WriteLine(ex);}
            finally{Application.ExitThread();}
        };
        timer.Start();
        Application.Run();
        return result;
    }
}
