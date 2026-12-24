using System;
using System.IO;
using System.IO.Pipes;
using System.Security.AccessControl;
using System.Security.Principal;
using System.Threading.Tasks;
using System.Web.Script.Serialization;
using Microsoft.Web.WebView2.Core;

// Only the bundled top-level document can request a session. No server before Start.
sealed class MonitorBridge : IDisposable {
    readonly CoreWebView2 core;
    readonly JavaScriptSerializer json = new JavaScriptSerializer();
    NamedPipeServerStream current;
    string id;

    public MonitorBridge(CoreWebView2 web, string page) {
        core = web;
        core.NavigationStarting += (s,e) => Dispose();
        core.ProcessFailed += (s,e) => Dispose();
        core.WebMessageReceived += (s,e) => {
            if (e.Source != page) return;
            try {
                var raw = e.WebMessageAsJson;
                if (raw.Length > 65536) return;
                var msg = json.Deserialize<Request>(raw);
                Guid guid;
                if (msg.channel != "after-hours-request" || !Guid.TryParse(msg.id, out guid)) return;
                if (msg.type == "start") {
                    Dispose();
                    id = msg.id;
                    Listen(raw);
                } else if (current != null && msg.id == id) {
                    if (msg.type == "stop") Dispose();
                    else if (msg.type == "ack" && current.IsConnected)
                        SessionPipe.Write(current,raw);
                }
            } catch { Offline(); }
        };
    }

    public class Request {
        public string channel {get;set;}
        public string id {get;set;}
        public string type {get;set;}
    }

    async void Listen(string start) {
        NamedPipeServerStream pipe = null;
        try {
            var acl = new PipeSecurity();
            acl.SetAccessRuleProtection(true,false);
            acl.AddAccessRule(new PipeAccessRule(WindowsIdentity.GetCurrent().User,
                PipeAccessRights.FullControl,AccessControlType.Allow));
            acl.AddAccessRule(new PipeAccessRule(new SecurityIdentifier(WellKnownSidType.NetworkSid,null),
                PipeAccessRights.FullControl,AccessControlType.Deny));
            current = pipe = new NamedPipeServerStream(SessionPipe.Name,PipeDirection.InOut,1,
                PipeTransmissionMode.Byte,PipeOptions.Asynchronous,4096,4096,acl);
            Reply("{\"type\":\"pair\"}");
            var connected = pipe.WaitForConnectionAsync();
            if (await Task.WhenAny(connected,Task.Delay(60000)) != connected) return;
            await connected;
            if (pipe != current) return;
            SessionPipe.Verify(pipe,true);
            SessionPipe.Write(pipe,start);
            while (pipe == current) {
                string data = await Task.Run(()=>SessionPipe.Read(pipe,1024));
                if (pipe == current) Reply(data);
            }
        } catch (Exception) {
            // A missing, rejected or disconnected companion always fails closed.
        } finally {
            if (pipe == current) Offline();
        }
    }

    void Reply(string data) {
        core.PostWebMessageAsJson(json.Serialize(new {id=id, data=json.DeserializeObject(data)}));
    }

    void Offline() {
        try { Reply("{\"type\":\"offline\"}"); } catch { }
        Dispose();
    }

    public void Dispose() {
        var pipe = current;
        current = null;
        if (pipe != null) pipe.Dispose();
    }
}
