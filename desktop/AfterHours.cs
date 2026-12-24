using System;
using System.Drawing;
using System.IO;
using System.Threading;
using System.Threading.Tasks;
using System.Diagnostics;
using System.Windows.Forms;
using System.Reflection;
using System.Security.Principal;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

[assembly: AssemblyTitle("After Hours")]
[assembly: AssemblyProduct("After Hours")]
[assembly: AssemblyVersion("0.7.7.0")]

sealed class AfterHours : Form {
    WebView2 view;
    readonly SignIn signIn = new SignIn(Application.ExecutablePath);
    readonly ToolStripMenuItem startup = new ToolStripMenuItem("Start in tray at sign-in");
    readonly Label notice = new Label {
        Dock = DockStyle.Fill, TextAlign = ContentAlignment.MiddleCenter,
        ForeColor = Color.Wheat, Text = "Opening After Hours..."
    };
    readonly Button retry = new Button {
        Dock = DockStyle.Bottom, Height = 48, Text = "Try again", Visible = false,
        BackColor = Color.Wheat
    };
    readonly Stopwatch stable = new Stopwatch();
    int failures, crashes;
    bool startHidden, opening;
    readonly NotifyIcon tray = new NotifyIcon();
    readonly ContextMenuStrip menu = new ContextMenuStrip();
    readonly string profile;
    readonly string assets;
    readonly EventWaitHandle activate;
    RegisteredWaitHandle waiter;
    bool quitting, maximized, initialized;

    [STAThread]
    static void Main(string[] args) {
        Application.EnableVisualStyles();
        Application.SetCompatibleTextRenderingDefault(false);
        string home = Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData);
        var profile = Path.Combine(home, "After Hours", "WebView2");
        var assets = Path.Combine(AppDomain.CurrentDomain.BaseDirectory, "www");
        Run(profile, assets, @"Local\AfterHours.Window." + WindowsIdentity.GetCurrent().User.Value,
            args.Length == 1 && args[0] == "--startup");
    }

    // A named auto-reset event doubles as the single-instance gate and activation
    // request. A launch during initialization remains signalled until OnShown.
    internal static void Run(string profile, string assets, string name, bool hidden) {
        bool first;
        using (var signal = new EventWaitHandle(false, EventResetMode.AutoReset, name, out first)) {
            if (!first) { if (!hidden) signal.Set(); return; }
            using (var window = new AfterHours(profile, assets, signal)) {
                window.startHidden = hidden;
                Application.Run(window);
            }
        }
    }

    internal AfterHours(string profile, string assets, EventWaitHandle activate) {
        this.profile = profile;
        this.assets = assets;
        this.activate = activate;
        Text = "After Hours";
        BackColor = Color.FromArgb(16,20,22);
        Icon = Icon.ExtractAssociatedIcon(Application.ExecutablePath);
        StartPosition = FormStartPosition.CenterScreen;
        var area = Screen.FromPoint(Cursor.Position).WorkingArea;
        ClientSize = new Size(Math.Min(1120, area.Width - 40), Math.Min(760, area.Height - 80));
        MinimumSize = new Size(480, 360);
        Controls.Add(notice);
        Controls.Add(retry);
        retry.Click += (s,e) => { failures = crashes = 0; OpenHallway(); };
        menu.Items.Add("Open After Hours", null, (s,e) => RestoreWindow());
        menu.Items.Add(startup);
        menu.Items.Add(new ToolStripSeparator());
        menu.Opening += (s,e) => {
            try { startup.Checked = signIn.Enabled; startup.Enabled = true; }
            catch { startup.Enabled = false; }
        };
        startup.Click += (s,e) => {
            try { signIn.Enabled = !signIn.Enabled; startup.Checked = signIn.Enabled; }
            catch (Exception error) { MessageBox.Show(error.Message,Text); }
        };
        menu.Items.Add("Quit After Hours", null, (s,e) => Quit());
        tray.Text = "After Hours";
        tray.Icon = Icon;
        tray.ContextMenuStrip = menu;
        tray.DoubleClick += (s,e) => RestoreWindow();
        tray.Visible = true;
    }

    protected override void SetVisibleCore(bool value) {
        if (value && startHidden) {
            startHidden = false;
            // Allow tray activation without showing a window or starting WebView2.
            var handle = Handle;
            Listen();
            return;
        }
        base.SetVisibleCore(value);
    }

    void Listen() {
        if (waiter != null) return;
        waiter = ThreadPool.RegisterWaitForSingleObject(activate, (state,timedOut) => {
            try { BeginInvoke((Action)RestoreWindow); }
            catch (InvalidOperationException) { /* Already closing. */ }
        }, null, Timeout.Infinite, false);
    }

    protected override void OnShown(EventArgs e) {
        base.OnShown(e);
        if (initialized) return;
        initialized = true;
        Listen();
        OpenHallway();
    }

    void ReleaseView() {
        var old = view;
        view = null;
        if (old != null) old.Dispose();
    }

    async void OpenHallway() {
        if (opening || quitting) return;
        opening = true;
        retry.Visible = false;
        notice.Visible = true;
        notice.Text = "Opening After Hours...";
        while (!quitting) {
            try {
                if (!File.Exists(Path.Combine(assets,"index.html")))
                    throw new FileNotFoundException("The bundled hallway is missing.");
                view = new WebView2 { Dock = DockStyle.Fill, DefaultBackgroundColor = BackColor };
                Controls.Add(view);
                view.BringToFront();
                if (!Visible) { var handle = view.Handle; }
                var loading = WebHost.Load(view, assets, profile);
                if (await Task.WhenAny(loading,Task.Delay(25000)) != loading) {
                    ObserveLateLoad(loading);
                    throw new TimeoutException("The hallway took too long to open.");
                }
                await loading;
                if (quitting) return;
                var current = view;
                current.CoreWebView2.ProcessFailed += (s,e) => {
                    if (quitting || current != view) return;
                    if (e.ProcessFailedKind == CoreWebView2ProcessFailedKind.BrowserProcessExited ||
                        e.ProcessFailedKind == CoreWebView2ProcessFailedKind.RenderProcessExited)
                        BeginInvoke((Action)(()=>Recover(current)));
                };
                notice.Visible = false;
                SetMemoryTarget();
                failures = 0;
                stable.Restart();
                opening = false;
                return;
            } catch (Exception ex) {
                if (quitting) return;
                ReleaseView();
                if (++failures >= 3) {
                    Failed(ex.Message);
                    return;
                }
                notice.Text = "Retrying After Hours...";
            }
            await Task.Delay(1000 * failures);
        }
    }

    static async void ObserveLateLoad(Task loading) {
        try { await loading; } catch { /* Already disposed after startup timeout. */ }
    }

    void Recover(WebView2 failed) {
        if (quitting || view != failed) return;
        ReleaseView();
        if (stable.ElapsedMilliseconds >= 60000) crashes = 0;
        if (++crashes >= 3) Failed("The window stopped repeatedly.");
        else OpenHallway();
    }

    void Failed(string reason) {
        opening = false;
        notice.Visible = true;
        notice.Text = "After Hours could not open.\n" + reason +
            "\n\nCheck the application files and WebView2 runtime. Your profile has not been reset.";
        retry.Visible = true;
    }

    void SetMemoryTarget() {
        if (view == null || view.IsDisposed) return;
        try {
            if (view.CoreWebView2 == null) return;
            view.CoreWebView2.MemoryUsageTargetLevel = Visible ?
                CoreWebView2MemoryUsageTargetLevel.Normal : CoreWebView2MemoryUsageTargetLevel.Low;
        } catch (InvalidOperationException) { /* WebView shutdown or recovery. */ }
        catch (NotImplementedException) { /* Older WebView2 runtime. */ }
    }

    void ToTray() {
        if (quitting || !Visible) return;
        // Keep the page alive for saves, timestamps and native acknowledgements.
        if (view != null) view.Visible = false;
        Hide();
        SetMemoryTarget();
    }

    void RestoreWindow() {
        if (quitting || IsDisposed) return;
        bool large = maximized;
        Show();
        if (view != null) view.Visible = true;
        if (WindowState == FormWindowState.Minimized)
            WindowState = large ? FormWindowState.Maximized : FormWindowState.Normal;
        SetMemoryTarget();
        Activate();
        if (view != null) view.Focus();
    }

    protected override void OnResize(EventArgs e) {
        base.OnResize(e);
        if (!initialized || quitting) return;
        if (WindowState == FormWindowState.Minimized) ToTray();
        else maximized = WindowState == FormWindowState.Maximized;
    }

    protected override void OnFormClosing(FormClosingEventArgs e) {
        if (!quitting && e.CloseReason == CloseReason.UserClosing) {
            e.Cancel = true;
            ToTray();
        }
        base.OnFormClosing(e);
    }

    async void Quit() {
        if (quitting) return;
        quitting = true;
        try {
            if (view != null && view.CoreWebView2 != null) {
                var save = view.ExecuteScriptAsync("window.dispatchEvent(new Event('after-hours-exit'))");
                if (await Task.WhenAny(save,Task.Delay(1500)) == save) await save;
                else ObserveLateLoad(save);
            }
        } catch (Exception) { /* A failed renderer may already be gone. */ }
        if (!IsDisposed) Close();
    }

    protected override void Dispose(bool disposing) {
        if (disposing && !IsDisposed) {
            quitting = true;
            if (waiter != null) waiter.Unregister(null);
            ReleaseView();
            tray.Visible = false;
            tray.Dispose();
            menu.Dispose();
        }
        base.Dispose(disposing);
    }
}
