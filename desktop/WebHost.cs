using System;
using System.Threading.Tasks;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

static class WebHost {
    const string Origin = "https://after-hours.test";

    internal static async Task Load(WebView2 view, string assets, string profile,
        CoreWebView2EnvironmentOptions options = null) {
        var env = await CoreWebView2Environment.CreateAsync(null, profile, options);
        if (view.IsDisposed) return;
        await view.EnsureCoreWebView2Async(env);
        if (view.IsDisposed) return;
        var core = view.CoreWebView2;
        core.Settings.AreHostObjectsAllowed = false;
        core.Settings.AreDevToolsEnabled = false;
        core.Settings.IsStatusBarEnabled = false;
        core.Settings.IsWebMessageEnabled = true;
        var bridge = new MonitorBridge(core, Origin + "/index.html");
        var ai = new Ollama();
        ai.Attach(core,Origin + "/index.html");
        view.Disposed += (s,a) => {bridge.Dispose();ai.Dispose();};
        await core.AddScriptToExecuteOnDocumentCreatedAsync(@"
          if (window === top && location.href === 'https://after-hours.test/index.html') {
            const native = window.chrome.webview;
            window.addEventListener('message', e => {
              if (e.origin === location.origin && e.source === window &&
                  e.data?.channel === 'after-hours-request') {
                const msg = e.data;
                if (msg.type === 'ack') msg.minutes = Math.max(0, Math.floor(msg.minutes));
                native.postMessage(msg);
              }
            });
            native.addEventListener('message', e => {
              if (e.data?.channel === 'after-hours-ai-result') return;
              window.postMessage({...e.data.data, id:e.data.id, channel:'after-hours-response'},location.origin);
            });
          }");
        core.NavigationStarting += (s, a) => a.Cancel = a.Uri != Origin + "/index.html";
        core.NewWindowRequested += (s, a) => a.Handled = true;
        core.AddWebResourceRequestedFilter("*", CoreWebView2WebResourceContext.All);
        core.WebResourceRequested += (s, a) => {
            var uri = new Uri(a.Request.Uri);
            if ((uri.Scheme == "https" || uri.Scheme == "http") &&
                uri.GetLeftPart(UriPartial.Authority) != Origin)
                a.Response = env.CreateWebResourceResponse(null, 403, "Offline", "");
        };
        core.SetVirtualHostNameToFolderMapping("after-hours.test", assets,
            CoreWebView2HostResourceAccessKind.Deny);
        // A successful HTML request alone can still leave a broken JS bundle.
        var ready = new TaskCompletionSource<bool>(TaskCreationOptions.RunContinuationsAsynchronously);
        core.WebMessageReceived += (s,e) => {
            if (e.Source == Origin + "/index.html" && e.WebMessageAsJson == "{\"channel\":\"after-hours-ready\"}")
                ready.TrySetResult(true);
        };
        core.NavigationCompleted += (s,e) => {
            if (!e.IsSuccess) ready.TrySetResult(false);
        };
        view.Disposed += (s,e) => ready.TrySetResult(false);
        core.Navigate(Origin + "/index.html");
        if (!await ready.Task && !view.IsDisposed)
            throw new InvalidOperationException("The local hallway could not load.");
    }
}
