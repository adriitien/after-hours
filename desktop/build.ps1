param(
    [string]$Output = "$PSScriptRoot\bin",
    [string]$Sdk = "$HOME\Downloads\AfterHours71\sdk"
)
$ErrorActionPreference = "Stop"
$root = Split-Path $PSScriptRoot
$compiler = "$env:windir\Microsoft.NET\Framework64\v4.0.30319\csc.exe"
$lib = Join-Path $Sdk "lib\net462"
if (!(Test-Path "$root\out\index.html")) { throw "Build the static desktop export first." }
$bin = (New-Item -ItemType Directory -Force -Path $Output).FullName
Copy-Item "$lib\Microsoft.Web.WebView2.Core.dll","$lib\Microsoft.Web.WebView2.WinForms.dll","$Sdk\runtimes\win-x64\native\WebView2Loader.dll" $bin -Force
$common = @("/nologo","/platform:x64","/target:winexe","/optimize+","/r:System.Web.Extensions.dll","/win32icon:$root\public\favicon.ico")
& $compiler @common "/out:$bin\AfterHours.exe" "/r:$bin\Microsoft.Web.WebView2.Core.dll" "/r:$bin\Microsoft.Web.WebView2.WinForms.dll" "$PSScriptRoot\AfterHours.cs" "$PSScriptRoot\SignIn.cs" /r:System.Net.Http.dll "$PSScriptRoot\WebHost.cs" "$PSScriptRoot\Ollama.cs" "$PSScriptRoot\OllamaProcess.cs" "$PSScriptRoot\MonitorBridge.cs" "$root\monitor\SessionPipe.cs"
if ($LASTEXITCODE) { throw "Desktop build failed" }
& $compiler @common "/out:$bin\Focus.exe" "$root\monitor\Focus.cs" "$root\monitor\SessionPipe.cs"
if ($LASTEXITCODE) { throw "Companion build failed" }
New-Item -ItemType Directory -Force "$bin\www" | Out-Null
Copy-Item "$root\out\*" "$bin\www" -Recurse -Force
Write-Output "$bin\AfterHours.exe"
