param(
    [switch]$TestBuild,
    [string]$Compiler="$HOME\Downloads\AfterHours77\compiler\ISCC.exe",
    [string]$Sdk="$HOME\Downloads\AfterHours71\sdk",
    [switch]$ReuseExport
)
$ErrorActionPreference='Stop'
$root=Split-Path $PSScriptRoot
$artifact=Join-Path $PSScriptRoot 'dist'
if ($TestBuild) { $artifact=Join-Path $PSScriptRoot 'bin\package-tests' }
New-Item -ItemType Directory -Force $artifact | Out-Null
if (!$ReuseExport) {
    Push-Location $root
    $previous=$env:AFTER_HOURS_DESKTOP
    try {
        $env:AFTER_HOURS_DESKTOP='1'
        npm.cmd run build
        if ($LASTEXITCODE) { throw 'Desktop export failed' }
    } finally { $env:AFTER_HOURS_DESKTOP=$previous; Pop-Location }
}
# Never package desktop/bin directly. It can contain test executables and old assets.
$stage=Join-Path $PSScriptRoot ("bin\payload-"+[guid]::NewGuid())
& "$PSScriptRoot\build.ps1" -Output $stage -Sdk $Sdk
$version=(Get-Item "$stage\AfterHours.exe").VersionInfo.FileVersion
$version=([version]$version).ToString(3)
$licenses=New-Item -ItemType Directory "$stage\licenses"
Copy-Item "$Sdk\LICENSE.txt" "$licenses\WebView2.txt"
Copy-Item "$Sdk\NOTICE.txt" "$licenses\WebView2-notice.txt"
Copy-Item "$root\node_modules\react\LICENSE" "$licenses\React.txt"
Copy-Item "$root\node_modules\react-dom\LICENSE" "$licenses\ReactDOM.txt"
Copy-Item "$root\node_modules\next\license.md" "$licenses\Next.md"
Copy-Item "$root\node_modules\@zip.js\zip.js\LICENSE" "$licenses\zip-js.txt"
$hostName=if ($TestBuild) {'local.after_hours.qa'} else {'local.after_hours.desktop'}
@{
  name=$hostName; description='After Hours desktop monitoring'; type='stdio'; path='Focus.exe'
  allowed_origins=@('chrome-extension://ongkcinkdfojhhghkjmchhankcanmela/')
} | ConvertTo-Json | Set-Content "$stage\desktop-host.json" -Encoding Ascii
$flags=@('/Qp',"/DStage=$stage","/DArtifact=$artifact")
$versions=@($version)
if ($TestBuild) { $flags+='/DTestBuild=1'; $versions=@('0.7.6',$version,'0.7.8') }
foreach ($v in $versions) {
    Set-Content "$stage\package.version" $v -Encoding Ascii -NoNewline
    if ($TestBuild) { Set-Content "$stage\www\fixture.txt" $v -Encoding Ascii -NoNewline }
    & $Compiler @flags "/DRelease=$v" "$PSScriptRoot\AfterHours.iss"
    if ($LASTEXITCODE) { throw 'Installer compilation failed' }
}
Get-ChildItem $artifact -Filter '*.exe' | Get-FileHash
