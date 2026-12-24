param([ValidatePattern('^[a-p]{32}$')][string]$ExtensionId, [switch]$Remove)
$ErrorActionPreference='Stop'
$key='HKCU:\Software\Google\Chrome\NativeMessagingHosts\local.after_hours.focus'
$bin=Join-Path $PSScriptRoot 'bin'
$manifest=Join-Path $bin 'host.json'
if($Remove){
  if((Test-Path $key) -and (Get-Item $key).GetValue('') -eq $manifest){Remove-Item -LiteralPath $key}
  return
}
New-Item -ItemType Directory -Force -Path $bin | Out-Null
$exe=Join-Path $bin 'Focus.exe'
& "$env:windir\Microsoft.NET\Framework64\v4.0.30319\csc.exe" /nologo /target:winexe /r:System.Web.Extensions.dll "/out:$exe" "$PSScriptRoot\Focus.cs" "$PSScriptRoot\SessionPipe.cs"
if($LASTEXITCODE){throw 'Companion build failed'}
if(!$ExtensionId){Write-Output 'Built companion only. Load monitor/extension in Chrome and rerun with -ExtensionId.';return}
if((Test-Path $key) -and (Get-Item $key).GetValue('') -ne $manifest){throw 'Another registration already exists'}
@{name='local.after_hours.focus';description='After Hours focus companion';path=$exe;type='stdio';allowed_origins=@("chrome-extension://$ExtensionId/")} | ConvertTo-Json | Set-Content -Encoding ASCII $manifest
New-Item -Path $key -Force | Out-Null
Set-Item -Path $key -Value $manifest
Write-Output 'Registered for this Windows user.'
