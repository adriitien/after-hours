param([Parameter(Mandatory)][ValidateSet('install','upgrade','failure','rollback','reinstall','cleanup')][string]$Stage)
$ErrorActionPreference='Stop'
$program=Join-Path $env:LOCALAPPDATA 'Programs\After Hours QA'
$package=Join-Path $PSScriptRoot '..\desktop\bin\package-tests'
$exe=Join-Path $program 'AfterHours.exe'
$uninstaller=Join-Path $program 'unins000.exe'
$manifest=Join-Path $program 'desktop-host.json'
$state='HKCU:\Software\AfterHours.InstallerQA'
$runKey="$state\Run"
$appKey='HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\AfterHours.InstallerQA_is1'
$links=@('DesktopDirectory','Programs') | ForEach-Object {
    Join-Path ([Environment]::GetFolderPath($_)) 'After Hours QA.lnk'
}
$marker=Join-Path $program 'fixture-owned.txt'
$command='"'+$exe+'" --startup'
function Assert-Check($Condition,$Message) {if (!$Condition) {throw $Message}}
function Invoke-Package([string]$File,[string]$Tag,[string]$Options='', [switch]$Reject) {
    $log=Join-Path $package "$Tag.log"
    $proc=Start-Process -FilePath $File -PassThru -WindowStyle Hidden -Wait -ArgumentList "/VERYSILENT /SUPPRESSMSGBOXES /NORESTART /LOG=""$log"" $Options"
    Write-Output "$Tag exit $($proc.ExitCode)"
    if (($proc.ExitCode -eq 0) -eq [bool]$Reject) {
        Get-Content $log -Tail 18
        throw "Unexpected result in $Tag"
    }
}
function Assert-Installed([string]$Version) {
    Assert-Check ((Get-Content "$program\package.version" -Raw) -eq $Version) 'Wrong program version'
    Assert-Check ((Get-Content "$program\www\fixture.txt" -Raw) -eq $Version) 'Wrong web asset version'
    Assert-Check ((Get-ItemProperty $appKey).DisplayVersion -eq $Version) 'Wrong uninstaller version'
    Assert-Check ((Get-Item "$state\Host").GetValue('') -eq $manifest) 'Wrong companion registration'
    $config=Get-Content $manifest -Raw | ConvertFrom-Json
    Assert-Check ($config.name -eq 'local.after_hours.qa' -and $config.path -eq 'Focus.exe') 'Unexpected companion'
    $shell=New-Object -ComObject WScript.Shell
    foreach($link in $links) {
        Assert-Check ((Test-Path $link) -and $shell.CreateShortcut($link).TargetPath -eq $exe) 'Broken shortcut'
    }
    foreach($file in 'Probe.exe','ShellCheck.exe','OllamaCheck.exe','WebView2','profile') {
        Assert-Check (!(Test-Path "$program\$file")) "Unexpected payload item $file"
    }
}
function Assert-Uninstalled {
    foreach($path in @($exe,$appKey,$manifest,"$state\Host",$uninstaller)+$links){
        Assert-Check (!(Test-Path $path)) "Uninstall left $path"
    }
    Assert-Check ((Get-Content $marker -Raw) -eq 'AfterHoursInstallerFixture') 'Unrelated data removed'
}
$first="$package\QA-0.7.6-x64.exe"
$update="$package\QA-0.7.7-x64.exe"
$broken="$package\QA-0.7.8-x64.exe"
if ($Stage -eq 'install'){
    foreach ($path in @($program,$state,$appKey)+$links) {Assert-Check (!(Test-Path $path)) "Existing test resource $path"}
    Invoke-Package $first fresh
    Assert-Installed '0.7.6'
    Set-Content $marker 'AfterHoursInstallerFixture' -Encoding Ascii -NoNewline
    New-Item -Path $runKey -Force | Out-Null
    New-ItemProperty -Path $runKey -Name 'After Hours QA' -Value $command | Out-Null
    return
}
Assert-Check ((Get-Content $marker -Raw) -eq 'AfterHoursInstallerFixture') 'Not a test installation'
Assert-Check ((Get-ItemProperty $appKey).InstallLocation.TrimEnd('\') -eq $program) 'Installation location changed'
switch ($Stage) {
    'upgrade' {
        $lock=[IO.File]::Open($exe,'Open','Read','Read')
        try {Invoke-Package $update locked -Reject} finally {$lock.Dispose()}
        Assert-Installed '0.7.6'
        Invoke-Package $update upgrade
        Assert-Installed '0.7.7'
        Assert-Check ((Get-Item $runKey).GetValue('After Hours QA') -eq $command) 'Startup preference changed'
    }
    'failure' {
        Invoke-Package $broken injected '/QAFAIL=1' -Reject
        Assert-Check ((Get-Content "$package\injected.log" -Raw) -match 'Injected test failure') 'Failure hook did not run'
        Assert-Installed '0.7.7'
    }
    'rollback' {
        Invoke-Package $first downgrade -Reject
        Assert-Installed '0.7.7'
        Invoke-Package $first rollback '/ALLOWROLLBACK=1'
        Assert-Installed '0.7.6'
    }
    'reinstall' {
        Invoke-Package $uninstaller uninstall
        Assert-Uninstalled
        Assert-Check ($null -eq (Get-Item $runKey).GetValue('After Hours QA')) 'Stale sign-in command'
        Invoke-Package $update reinstall
        Assert-Installed '0.7.7'
        Invoke-Package $update repair
        Assert-Installed '0.7.7'
    }
    'cleanup' {
        Set-ItemProperty -Path $runKey -Name 'After Hours QA' -Value 'Other application'
        Invoke-Package $uninstaller cleanup
        Assert-Uninstalled
        Assert-Check ((Get-Item $runKey).GetValue('After Hours QA') -eq 'Other application') 'Unrelated command changed'
        Remove-ItemProperty -Path $runKey -Name 'After Hours QA'
        foreach ($key in $runKey,$state) {
            $item=Get-Item $key
            if (!$item.ValueCount -and !$item.SubKeyCount) {Remove-Item -LiteralPath $key}
        }
        Remove-Item -LiteralPath $marker
        if (!(Get-ChildItem -LiteralPath $program -Force)) { [IO.Directory]::Delete($program,$false) }
        Write-Output 'QA cleanup complete'
    }
}
