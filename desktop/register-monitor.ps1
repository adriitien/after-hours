param(
    [string]$Folder = "$env:LOCALAPPDATA\Programs\After Hours",
    [Parameter(Mandatory)][ValidatePattern('^[a-p]{32}$')][string]$ExtensionId
)
$ErrorActionPreference = 'Stop'
$name = 'local.after_hours.desktop'
$key = "HKCU:\Software\Google\Chrome\NativeMessagingHosts\$name"
$exe = (Resolve-Path -LiteralPath (Join-Path $Folder 'Focus.exe')).Path
$manifest = Join-Path (Split-Path $exe) 'desktop-host.json'
if ((Test-Path $key) -and (Get-Item $key).GetValue('') -ne $manifest) {
    throw 'A different desktop companion is already registered.'
}
$data = @{
    name = $name
    description = 'After Hours desktop monitoring'
    path = $exe
    type = 'stdio'
    allowed_origins = @("chrome-extension://$ExtensionId/")
}
[IO.File]::WriteAllText($manifest,($data | ConvertTo-Json),[Text.UTF8Encoding]::new($false))
New-Item -Path $key -Force | Out-Null
Set-Item -Path $key -Value $manifest
if ((Get-Item $key).GetValue('') -ne $manifest) { throw 'Registration verification failed' }
Write-Output $manifest
