param([string]$Folder = "$env:LOCALAPPDATA\Programs\After Hours")
$ErrorActionPreference = "Stop"
$exe = (Resolve-Path -LiteralPath (Join-Path $Folder 'AfterHours.exe')).Path
$shell = New-Object -ComObject WScript.Shell
foreach ($place in 'DesktopDirectory','Programs') {
    $dir = [Environment]::GetFolderPath($place)
    if (!$dir) { throw "Cannot locate $place" }
    $path = Join-Path $dir 'After Hours.lnk'
    $link = $shell.CreateShortcut($path)
    if ((Test-Path -LiteralPath $path) -and ($link.TargetPath -ne $exe)) {
        throw "An unrelated shortcut already exists at $path"
    }
    $link.TargetPath = $exe
    $link.WorkingDirectory = Split-Path $exe
    $link.IconLocation = "$exe,0"
    $link.Arguments = ''
    $link.Description = 'Open After Hours'
    $link.Save()
    if ($shell.CreateShortcut($path).TargetPath -ne $exe) { throw "Shortcut verification failed" }
    Write-Output $path
}
