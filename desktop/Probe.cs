// Stage 7.1 test host only. Never ship the automation port in a release build.
using System;
using System.IO;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

class Probe : Form {
    readonly WebView2 view = new WebView2 { Dock = DockStyle.Fill };

    [STAThread]
    static void Main() {
        Application.EnableVisualStyles();
        Application.Run(new Probe());
    }

    protected override async void OnShown(EventArgs e) {
        base.OnShown(e);
        try {
            var args = Environment.GetCommandLineArgs();
            Text = "After Hours - offline test";
            ClientSize = new System.Drawing.Size(1100, 700);
            Controls.Add(view);
            var options = new CoreWebView2EnvironmentOptions("--remote-debugging-port=0");
            await WebHost.Load(view, args[1], args[2], options);
            if (args.Length > 3 && args[3]=="--visibility-test") {
                var timer=new Timer {Interval=250};
                timer.Tick+=async (s,evt)=>{
                    bool hidden=File.Exists(Path.Combine(args[2],"hide.fixture"));
                    if (Visible!=hidden) return;
                    timer.Stop();
                    if (hidden) { view.Visible=false; Hide(); }
                    else { Show(); view.Visible=true; }
                    view.CoreWebView2.MemoryUsageTargetLevel=hidden ?
                        CoreWebView2MemoryUsageTargetLevel.Low : CoreWebView2MemoryUsageTargetLevel.Normal;
                    await System.Threading.Tasks.Task.Delay(500);
                    File.WriteAllText(Path.Combine(args[2],"visibility.txt"),
                        await view.ExecuteScriptAsync("document.visibilityState"));
                    timer.Start();
                };
                FormClosed+=(s,evt)=>timer.Dispose();
                timer.Start();
            }
        } catch (Exception ex) {
            Console.Error.WriteLine(ex);
            Environment.ExitCode = 1;
            Close();
        }
    }
}
