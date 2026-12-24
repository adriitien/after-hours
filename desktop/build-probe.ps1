$ErrorActionPreference = "Stop"
$bin = "$HOME\Downloads\AfterHours71"
$lib = "$bin\sdk\lib\net462"
Copy-Item "$lib\Microsoft.Web.WebView2.Core.dll","$lib\Microsoft.Web.WebView2.WinForms.dll","$bin\sdk\runtimes\win-x64\native\WebView2Loader.dll" $bin -Force
& "$env:windir\Microsoft.NET\Framework64\v4.0.30319\csc.exe" /nologo /define:PROBE /platform:x64 /target:winexe "/out:$bin\Probe.exe" "/r:$bin\Microsoft.Web.WebView2.Core.dll" "/r:$bin\Microsoft.Web.WebView2.WinForms.dll" /r:System.Web.Extensions.dll desktop\Probe.cs desktop\WebHost.cs /r:System.Net.Http.dll desktop\Ollama.cs desktop\OllamaProcess.cs desktop\MonitorBridge.cs monitor\SessionPipe.cs
if ($LASTEXITCODE) { throw "Probe build failed" }
& "$env:windir\Microsoft.NET\Framework64\v4.0.30319\csc.exe" /nologo /define:PROBE /target:winexe "/out:$bin\Focus.exe" /r:System.Web.Extensions.dll monitor\Focus.cs monitor\SessionPipe.cs
if ($LASTEXITCODE) { throw "Companion build failed" }
