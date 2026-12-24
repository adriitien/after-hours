// Part of ShellCheck. No writes to the Windows Run key or personal WebView profile.
using System;
using System.IO;
using System.Linq;
using System.Diagnostics;
using System.Threading;
using System.Threading.Tasks;
using System.Windows.Forms;
using System.Reflection;
using System.Collections.Generic;
using Microsoft.Win32;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

partial class ShellCheck {
    static readonly List<Process> owned = new List<Process>();
    static bool soak;
    static string sandbox, profileDir, files;
    static readonly BindingFlags fields=BindingFlags.NonPublic|BindingFlags.Instance;

    static async Task Ready(WebView2 previous) {
        await Wait(()=>Field<WebView2>("view")!=null && Field<WebView2>("view")!=previous &&
            !Field<bool>("opening"),"The hallway did not recover");
        view=Field<WebView2>("view");
        await Script("!!document.querySelector('.door.playable:enabled')");
        var env=view.CoreWebView2.Environment;
        Check(String.Equals(Path.GetFullPath(env.UserDataFolder).TrimEnd('\\'),profileDir,
            StringComparison.OrdinalIgnoreCase),"Refuse to test an unexpected profile");
        foreach(var info in env.GetProcessInfos())
            owned.Add(Process.GetProcessById(info.ProcessId));
    }

    static async Task Fault(CoreWebView2ProcessKind kind) {
        var core=view.CoreWebView2;
        var id=core.Environment.GetProcessInfos().First(x=>x.Kind==kind).ProcessId;
        var child=owned.Last(x=>x.Id==id && !x.HasExited);
        Check(child.ProcessName=="msedgewebview2" && Directory.Exists(profileDir),"Wrong test process");
        child.Kill();
        await Ready(view);
        await Script("localStorage.getItem('test-sentinel')==='preserved'");
        Console.WriteLine("Recovered isolated "+kind+" failure");
    }

    static async Task CheckLifecycle(Type type,string bin,EventWaitHandle signal,string testKey) {
        await Task.Delay(500);
        Check(tray.Visible && !window.Visible && Field<WebView2>("view")==null && !Directory.Exists(profileDir),
            "Sign-in opened a window or browser");
        Console.WriteLine("Hidden startup without WebView passed");

        // Exercise the same menu handler, redirected to a uniquely named non-startup test key.
        var field=type.GetField("signIn",fields);
        var settings=Activator.CreateInstance(field.FieldType,fields,null,
            new object[]{Path.Combine(bin,"AfterHours.exe"),testKey},null);
        field.SetValue(window,settings);
        var toggle=Field<ToolStripMenuItem>("startup");
        toggle.PerformClick();
        using(var key=Registry.CurrentUser.OpenSubKey(testKey)){
            Check(toggle.Checked && (string)key.GetValue("After Hours")==
                "\""+Path.Combine(bin,"AfterHours.exe")+"\" --startup","Invalid command");
        }
        toggle.PerformClick();
        using(var key=Registry.CurrentUser.OpenSubKey(testKey))
            Check(!toggle.Checked && key.GetValue("After Hours")==null,"Disable failed");
        Console.WriteLine("Sign-in opt-in and opt-out passed against disposable key");

        signal.Set();
        await Wait(()=>Field<Button>("retry").Visible,"Persistent failure was not bounded");
        Check(Field<int>("failures")==3,"Retry limit");
        Field<Button>("retry").PerformClick();
        await Wait(()=>Field<int>("failures")==1,"Expected missing asset failure");
        var source=Path.Combine(bin,"www");
        foreach(var file in Directory.GetFiles(source,"*",SearchOption.AllDirectories)){
            var destination=Path.Combine(files,file.Substring(source.Length+1));
            Directory.CreateDirectory(Path.GetDirectoryName(destination));
            File.Copy(file,destination);
        }
        await Ready(null);
        Console.WriteLine("Three-attempt limit, manual retry and automatic recovery passed");
        await view.ExecuteScriptAsync(@"localStorage.setItem('test-sentinel','preserved');
          const now=Date.now(), section={text:'Test',filename:'',pages:[],reviewed:true};
          const db=indexedDB.open('after-hours-assignments',3);
          db.onsuccess=()=>{
            const tx=db.result.transaction('doors','readwrite');
            tx.objectStore('doors').put({id:'test',doorId:'logic-study',version:1,revision:1,
              title:'Lifecycle check',course:'',brief:section,rubric:section,unit:'marks',total:'',due:'',criteria:[],
              focus:{history:[],active:{id:'test',goal:'Recover',started:now-80000,since:now-80000,banked:0,monitored:true}}},'logic-study');
            tx.oncomplete=()=>{db.result.close();localStorage.setItem('after-hours.desktop-clock',
                JSON.stringify({id:'test',since:now-80000,time:now-50000}));window.seeded=true}
          }");
        await Script("window.seeded===true");
        await Fault(CoreWebView2ProcessKind.Renderer);
        await Script("document.querySelector('.door.preview').innerText.includes('Paused')");
        await view.ExecuteScriptAsync("document.querySelector('.door.preview').click()");
        await Script("document.body.innerText.includes('Monitoring off') && document.body.innerText.includes('Resume timer')");
        await view.ExecuteScriptAsync("Array.from(document.querySelectorAll('button')).find(b=>b.innerText==='Resume timer').click()");
        await Script("document.body.innerText.includes('Connect monitor') && document.body.innerText.includes('Monitoring off')");
        Console.WriteLine("Interrupted session paused and explicit resume did not start monitoring");
        await Fault(CoreWebView2ProcessKind.Browser);
        await Script("document.querySelector('.door.preview').innerText.includes('Paused')");
        if(soak) await Measure("Installed visible",60000);
        window.Close();
        Check(!window.Visible,"Close did not hide the recovered window");
        await Task.Delay(700);
        Console.WriteLine("Tray visibility: "+await view.ExecuteScriptAsync("[document.visibilityState,document.documentElement.className]"));
        await Script("document.hidden && document.documentElement.classList.contains('hallway-hidden')");
        if(soak) {
            for(int i=1;i<=3;i++) await Measure("Installed tray minute "+i,60000);
        } else await Measure("Extended tray",120000);
        await Script("document.hidden && document.getAnimations().every(a=>a.playState==='paused')");
        signal.Set();
        await Wait(()=>window.Visible,"Restore after extended tray");
        await Script("!document.hidden && document.querySelector('.door.preview').innerText.includes('Paused')");
        passed=true;
    }

    static int Lifecycle(Type type,string bin) {
        var id=Guid.NewGuid().ToString();
        sandbox=Path.Combine(Path.GetTempPath(),"ah75-"+id);
        profileDir=Path.Combine(sandbox,"profile");
        files=Path.Combine(sandbox,"www");
        var testKey=@"Software\AfterHoursTest-"+id;
        using(var signal=new EventWaitHandle(false,EventResetMode.AutoReset)){
            window=(Form)Activator.CreateInstance(type,fields,null,new object[]{profileDir,files,signal},null);
            type.GetField("startHidden",fields).SetValue(window,true);
            tray=Field<NotifyIcon>("tray");
            var timer=new System.Windows.Forms.Timer{Interval=200};
            timer.Tick+=async (s,e)=>{
                timer.Stop();
                try { await CheckLifecycle(type,bin,signal,testKey); }
                catch(Exception ex){Console.Error.WriteLine(ex);}
                finally {tray.ContextMenuStrip.Items[tray.ContextMenuStrip.Items.Count-1].PerformClick();}
            };
            timer.Start();
            try {Application.Run(window);}
            finally { Registry.CurrentUser.DeleteSubKey(testKey,false);timer.Dispose(); }
            Check(window.IsDisposed && !tray.Visible,"Quit failed");
            foreach(var p in owned){
                Check(p.HasExited || p.WaitForExit(10000),"WebView process outlived test");
                p.Dispose();
            }
            Console.WriteLine("Tray removed and all tracked WebView processes exited");
            return passed?0:1;
        }
    }
}
