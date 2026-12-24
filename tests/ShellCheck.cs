using System;
using System.IO;
using System.Linq;
using System.Threading;
using System.Threading.Tasks;
using System.Reflection;
using System.Diagnostics;
using System.Security.Principal;
using System.Windows.Forms;
using Microsoft.Web.WebView2.WinForms;

// Load the compiled release form without adding automation hooks to the app.
// Use a disposable profile. Actual secondary launches must signal this window.
partial class ShellCheck {
    static Form window;
    static NotifyIcon tray;
    static WebView2 view;
    static string[] launches;
    static bool passed;
    static T Field<T>(string key) {
        return (T)window.GetType().GetField(key,BindingFlags.NonPublic|BindingFlags.Instance).GetValue(window);
    }
    static void Check(bool ok,string message) {
        if (!ok) throw new Exception(message);
    }
    static async Task Wait(Func<bool> ready, string message) {
        for (int i=0; i<150; ++i) {
            if (ready()) return;
            await Task.Delay(100);
        }
        throw new Exception(message);
    }
    static async Task Script(string expression) {
        for (int i=0; i<60; ++i) {
            if (await view.ExecuteScriptAsync(expression)=="true") return;
            await Task.Delay(120);
        }
        throw new Exception("Failed: "+expression);
    }
    static async Task Measure(string mode,int milliseconds=6000) {
        var ids=view.CoreWebView2.Environment.GetProcessInfos().Select(p=>p.ProcessId)
            .Concat(new[]{Process.GetCurrentProcess().Id}).Distinct().ToArray();
        var processes=ids.Select(id=>Process.GetProcessById(id)).ToList();
        var start=processes.Sum(p=>p.TotalProcessorTime.TotalMilliseconds);
        var clock=Stopwatch.StartNew();
        var before=processes.Sum(p=>p.PrivateMemorySize64);
        await Task.Delay(milliseconds);
        if (processes.Any(p=>p.HasExited)) Console.WriteLine("Process set changed; skipped CPU sample");
        else {
            foreach(var process in processes)process.Refresh();
            Console.WriteLine("Private memory: {0:F1} to {1:F1} MiB",before/1048576.0,processes.Sum(p=>p.PrivateMemorySize64)/1048576.0);
            var cpu=processes.Sum(p=>p.TotalProcessorTime.TotalMilliseconds)-start;
            Console.WriteLine("{0}: {1:F2}% CPU over {2} ms ({3} processes)",mode,
                cpu*100/clock.ElapsedMilliseconds/Environment.ProcessorCount,clock.ElapsedMilliseconds,ids.Length);
        }
        foreach(var p in processes)p.Dispose();
    }
    static async void Test(object sender,EventArgs e) {
        try {
            await Wait(()=>Field<WebView2>("view")!=null,"Waiting for WebView control");
            view=Field<WebView2>("view");
            await Wait(()=>view.CoreWebView2!=null && view.CoreWebView2.Source.EndsWith("/index.html"),"WebView startup");
            await Script("!!document.querySelector('.door.playable:enabled')");
            Check(tray.Visible && tray.Icon!=null,"Missing tray icon");
            Check(!view.CoreWebView2.Settings.AreDevToolsEnabled,"Unexpected developer UI");
            Console.WriteLine("Hallway ready, tray icon present");
            await view.ExecuteScriptAsync("window.probeToken = 47;document.querySelector('.door.playable').click()");
            await Script("Array.from(document.querySelectorAll('button')).some(b=>b.innerText==='Start session')");
            await view.ExecuteScriptAsync("Array.from(document.querySelectorAll('button')).find(b=>b.innerText==='Start session').click()");
            await Script("!!localStorage.getItem('after-hours.demo.v1')");
            await Measure("Visible");
            window.WindowState=FormWindowState.Minimized;
            await Wait(()=>!window.Visible,"Minimise");
            await Script("document.hidden && document.documentElement.classList.contains('hallway-hidden') && document.getAnimations().every(a=>a.playState==='paused')");
            await Measure("Hidden");
            tray.ContextMenuStrip.Items[0].PerformClick();
            await Wait(()=>window.Visible && window.WindowState!=FormWindowState.Minimized,"Tray open");
            await Script("!document.hidden && !document.documentElement.classList.contains('hallway-hidden') && window.probeToken===47");
            window.Close();
            Check(!window.Visible && !window.IsDisposed,"Close did not hide");
            typeof(NotifyIcon).GetMethod("OnDoubleClick",BindingFlags.NonPublic|BindingFlags.Instance)
                .Invoke(tray,new object[]{EventArgs.Empty});
            await Wait(()=>window.Visible,"Tray double-click");
            window.Close();
            var exe=Path.Combine(AppDomain.CurrentDomain.BaseDirectory,"AfterHours.exe");
            using(var child=Process.Start(new ProcessStartInfo(exe,"--startup"){UseShellExecute=false})){
                await Wait(()=>child.HasExited,"Duplicate sign-in process");
                await Task.Delay(300);
                Check(!window.Visible,"Sign-in interrupted the existing tray session");
            }
            Console.WriteLine("Duplicate sign-in left the existing tray session hidden");
            foreach (var launch in launches) {
                window.Close();
                Check(!window.Visible,"Must hide before activation");
                using(var child=Process.Start(new ProcessStartInfo(launch){UseShellExecute=true})){
                    await Wait(()=>window.Visible,"Secondary launch: "+launch);
                    if(child!=null)await Wait(()=>child.HasExited,"Duplicate instance");
                }
                await Script("window.probeToken===47 && !document.hidden && !!localStorage.getItem('after-hours.demo.v1')");
                Console.WriteLine("Same window restored by "+launch);
            }
            window.Close();
            passed=true;
        } catch(Exception ex) {
            Console.Error.WriteLine(ex);
        } finally {
            tray.ContextMenuStrip.Items[tray.ContextMenuStrip.Items.Count-1].PerformClick();
        }
    }
    [STAThread] static int Main(string[] args) {
        Application.EnableVisualStyles();
        Application.SetCompatibleTextRenderingDefault(false);
        var bin=AppDomain.CurrentDomain.BaseDirectory;
        if (args.Contains("--installed-soak")) {
            soak=true;
            bin=Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),"Programs","After Hours");
        }
        var exe=Path.Combine(bin,"AfterHours.exe");
        var type=Assembly.LoadFrom(exe).GetType("AfterHours",true);
        if (soak || args.Contains("--lifecycle"))return Lifecycle(type,bin);
        launches=args.Length==0?new[]{exe}:args;
        var profile=Path.Combine(Path.GetTempPath(),"ah74-"+Guid.NewGuid());
        bool first;
        using(var signal=new EventWaitHandle(false,EventResetMode.AutoReset,
            @"Local\AfterHours.Window."+WindowsIdentity.GetCurrent().User.Value,out first)){
            Check(first,"After Hours is already running; leave the open session alone.");
            var flags=BindingFlags.NonPublic|BindingFlags.Instance;
            window=(Form)Activator.CreateInstance(type,flags,null,new object[]{profile,Path.Combine(bin,"www"),signal},null);
            tray=(NotifyIcon)type.GetField("tray",flags).GetValue(window);
            view=(WebView2)type.GetField("view",flags).GetValue(window);
            window.Shown+=Test;
            Application.Run(window);
            Check(window.IsDisposed && view.IsDisposed && !tray.Visible,"Incomplete quit");
            Console.WriteLine("Quit disposed the window, WebView and tray");
            return passed?0:1;
        }
    }
}
