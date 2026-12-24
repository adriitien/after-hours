param([switch]$Shortcuts,[switch]$Lifecycle,[switch]$InstalledSoak)
$ErrorActionPreference = 'Stop'
$bin = (Resolve-Path "$PSScriptRoot\..\desktop\bin").Path
$links = @()
if ($InstalledSoak) { $links += "--installed-soak" }
if ($Lifecycle) { $links += "--lifecycle" }
if ($Shortcuts) {
    foreach ($location in 'DesktopDirectory','Programs') {
        $links += (Resolve-Path -LiteralPath (Join-Path ([Environment]::GetFolderPath($location)) 'After Hours.lnk')).Path
    }
}
& "$env:windir\Microsoft.NET\Framework64\v4.0.30319\csc.exe" /nologo /platform:x64 "/out:$bin\ShellCheck.exe" "/win32icon:$bin\www\favicon.ico" "/r:$bin\Microsoft.Web.WebView2.Core.dll" "/r:$bin\Microsoft.Web.WebView2.WinForms.dll" "$PSScriptRoot\ShellCheck.cs" "$PSScriptRoot\LifecycleCheck.cs"
if ($LASTEXITCODE) { throw 'Shell check compilation failed' }
& "$bin\ShellCheck.exe" @links
if ($LASTEXITCODE) { throw 'Shell check failed' }
