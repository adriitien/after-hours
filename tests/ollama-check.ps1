$ErrorActionPreference='Stop'
$bin=(Resolve-Path "$PSScriptRoot\..\desktop\bin").Path
& "$env:windir\Microsoft.NET\Framework64\v4.0.30319\csc.exe" /nologo /platform:x64 "/out:$bin\OllamaCheck.exe" "/r:$bin\Microsoft.Web.WebView2.Core.dll" /r:System.Net.Http.dll /r:System.Web.Extensions.dll "$PSScriptRoot\OllamaCheck.cs" "$PSScriptRoot\..\desktop\Ollama.cs" "$PSScriptRoot\..\desktop\OllamaProcess.cs"
if ($LASTEXITCODE) { throw 'Ollama test build failed' }
& "$bin\OllamaCheck.exe"
if ($LASTEXITCODE) { throw 'Ollama checks failed' }
