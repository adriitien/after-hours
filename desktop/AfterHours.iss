; Build only from a fresh allowlisted staging directory (package.ps1).
#ifdef TestBuild
  #define Product "After Hours QA"
  #define Identity "AfterHours.InstallerQA"
  #define HostName "local.after_hours.qa"
  #define RunPath "Software\AfterHours.InstallerQA\Run"
  #define HostPath "Software\AfterHours.InstallerQA\Host"
  #define OutputPrefix "QA"
#else
  #define Product "After Hours"
  #define Identity "AdrianTien.AfterHours"
  #define HostName "local.after_hours.desktop"
  #define RunPath "Software\Microsoft\Windows\CurrentVersion\Run"
  #define HostPath "Software\Google\Chrome\NativeMessagingHosts\local.after_hours.desktop"
  #define OutputPrefix "AfterHours-Setup"
#endif

[Setup]
AppId={#Identity}
AppName={#Product}
AppVersion={#Release}
VersionInfoVersion={#Release}.0
AppPublisher=Adrian Tien
DefaultDirName={localappdata}\Programs\{#Product}
DisableDirPage=yes
DisableProgramGroupPage=yes
UsePreviousAppDir=no
PrivilegesRequired=lowest
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
MinVersion=10.0
WizardStyle=modern
SetupIconFile=..\public\favicon.ico
UninstallDisplayIcon={app}\AfterHours.exe
UninstallDisplayName={#Product}
OutputDir={#Artifact}
OutputBaseFilename={#OutputPrefix}-{#Release}-x64
Compression=lzma2
SolidCompression=yes
SetupMutex=Local\{#Identity}.Setup
CloseApplications=no
RestartApplications=no
AlwaysRestart=no
UninstallLogMode=append
ChangesAssociations=no

[Files]
Source: "{#Stage}\*"; DestDir: "{app}"; Flags: recursesubdirs ignoreversion; BeforeInstall: SaveOld

#ifdef TestBuild
; Force an actual destination write failure after all normal payload entries.
; package.version is an existing file, so it cannot contain a child.
Source: "{#Stage}\package.version"; DestDir: "{app}\package.version"; DestName: "blocked.fixture"; Check: InjectFault
#endif

[Icons]
Name: "{userdesktop}\{#Product}"; Filename: "{app}\AfterHours.exe"; WorkingDir: "{app}"
Name: "{userprograms}\{#Product}"; Filename: "{app}\AfterHours.exe"; WorkingDir: "{app}"

[Registry]
Root: HKCU; Subkey: "{#HostPath}"; ValueType: string; ValueName: ""; ValueData: "{app}\desktop-host.json"

[Run]
#ifndef TestBuild
Filename: "{app}\AfterHours.exe"; Description: "Open After Hours"; Flags: postinstall nowait skipifsilent unchecked
#endif

[Messages]
ConfirmUninstall=Remove %1 from this computer? Saved assignments, study history and browser profiles will stay on this computer.

[Code]
const
  RuntimeKey = 'Software\Microsoft\EdgeUpdate\Clients\{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}';
  HostKey = '{#HostPath}';
  StartKey = '{#RunPath}';
  ProductName = '{#Product}';
var
  Saved: TStringList;
  Finished, HadRegistration: Boolean;
  OldManifest: String;

function ExpectedFolder: String;
begin
  Result := ExpandConstant('{localappdata}\Programs\{#Product}');
end;

function HasRuntime(Root: Integer): Boolean;
var
  V: String;
begin
  Result := RegQueryStringValue(Root, RuntimeKey, 'pv', V) and (V <> '') and (V <> '0.0.0.0');
end;

function Available(const Path: String): Boolean;
var
  Stream: TFileStream;
begin
  Result := True;
  if not FileExists(Path) then exit;
  try
    Stream := TFileStream.Create(Path, fmOpenReadWrite or fmShareExclusive);
    Stream.Free;
  except
    Result := False;
  end;
end;

function AppClosed: Boolean;
begin
  Result := Available(ExpandConstant('{app}\AfterHours.exe')) and
            Available(ExpandConstant('{app}\Focus.exe'));
end;

function OwnShortcut(const Path: String): Boolean;
var
  Shell, Link: Variant;
begin
  Result := not FileExists(Path);
  if Result then exit;
  try
    Shell := CreateOleObject('WScript.Shell');
    Link := Shell.CreateShortcut(Path);
    Result := CompareText(Link.TargetPath, ExpandConstant('{app}\AfterHours.exe')) = 0;
  except
    Result := False;
  end;
end;

function PrepareToInstall(var NeedsRestart: Boolean): String;
var
  Old: AnsiString;
  Prior, Next: Int64;
  Framework: Cardinal;
begin
  Result := '';
  if CompareText(ExpandConstant('{app}'), ExpectedFolder) <> 0 then
    Result := 'Install to the standard per-user program folder.'
  else if not (HasRuntime(HKLM32) or HasRuntime(HKCU32)) then
    Result := 'Install the Microsoft Edge WebView2 Evergreen Runtime, then retry.'
  else if not RegQueryDWordValue(HKLM32, 'Software\Microsoft\NET Framework Setup\NDP\v4\Full', 'Release', Framework)
          or (Framework < 528040) then
    Result := 'Install .NET Framework 4.8 or later, then retry.'
  else if not AppClosed then
    Result := 'Save your work, stop monitoring and choose Quit After Hours in the tray. Then retry.'
  else if not OwnShortcut(ExpandConstant('{userdesktop}\{#Product}.lnk')) or
          not OwnShortcut(ExpandConstant('{userprograms}\{#Product}.lnk')) then
    Result := 'A different shortcut already uses this name. Rename it before installing.';
  if Result <> '' then exit;
  HadRegistration := RegQueryStringValue(HKCU, HostKey, '', OldManifest);
  if RegValueExists(HKCU, HostKey, '') and ((not HadRegistration) or
      (CompareText(OldManifest, ExpandConstant('{app}\desktop-host.json')) <> 0)) then
    Result := 'A different desktop monitoring host is already registered.';
  if LoadStringFromFile(ExpandConstant('{app}\package.version'), Old) and
      StrToVersion(Trim(String(Old)), Prior) and StrToVersion('{#Release}', Next) and
      (ComparePackedVersion(Prior, Next) > 0) and (ExpandConstant('{param:ALLOWROLLBACK|0}') <> '1') then
    Result := 'A newer version is installed. Use /ALLOWROLLBACK=1 only for a compatible older package.';
end;

procedure SaveFileOnce(const Target: String);
var
  Temp: String;
begin
  if not FileExists(Target) or (Saved.IndexOf(Target) >= 0) then exit;
  Temp := ExpandConstant('{tmp}\previous-') + IntToStr(Saved.Count);
  if not FileCopy(Target, Temp, True) then RaiseException('Could not back up ' + Target);
  Saved.Add(Target);
end;

procedure SaveOld;
begin
  SaveFileOnce(ExpandConstant(CurrentFileName));
end;

#ifdef TestBuild
function InjectFault: Boolean;
begin
  Result := ExpandConstant('{param:QAFAIL|0}') = '1';
  if Result then Log('Injected test failure');
end;
#endif

procedure CurStepChanged(Step: TSetupStep);
begin
  if Step = ssInstall then begin
    Saved := TStringList.Create;
    SaveFileOnce(ExpandConstant('{userdesktop}\{#Product}.lnk'));
    SaveFileOnce(ExpandConstant('{userprograms}\{#Product}.lnk'));
  end;

  if Step = ssDone then Finished := True;
end;

procedure RemoveOwned(const Key, Name, Expected: String);
var
  Actual: String;
begin
  if RegQueryStringValue(HKCU, Key, Name, Actual) and (CompareText(Actual, Expected) = 0) then begin
    RegDeleteValue(HKCU, Key, Name);
    if Key = HostKey then RegDeleteKeyIfEmpty(HKCU, Key);
  end;
end;

procedure DeinitializeSetup;
var
  I: Integer;
  Failed: Boolean;
begin
  if Saved = nil then exit;
  Log('Saved count ' + IntToStr(Saved.Count));
  if not Finished then begin
    Failed := False;
    for I := 0 to Saved.Count - 1 do begin
      Log('Restoring ' + Saved[I]);
      ForceDirectories(ExtractFileDir(Saved[I]));
      if not FileCopy(ExpandConstant('{tmp}\previous-') + IntToStr(I), Saved[I], False) then
        begin Log('Restore failed'); Failed := True; end;
    end;
    if HadRegistration then RegWriteStringValue(HKCU, HostKey, '', OldManifest)
    else RemoveOwned(HostKey, '', ExpandConstant('{app}\desktop-host.json'));
    if Failed then SuppressibleMsgBox('Some program files could not be restored. Run the previous installer to repair them.', mbError, MB_OK, IDOK);
  end;
  Saved.Free;
end;

function InitializeUninstall: Boolean;
begin
  Result := AppClosed;
  if not Result then SuppressibleMsgBox('Stop monitoring and choose Quit After Hours from the tray before uninstalling.', mbError, MB_OK, IDOK);
end;

procedure CurUninstallStepChanged(Step: TUninstallStep);
begin
  if Step = usPostUninstall then begin
    RemoveOwned(HostKey, '', ExpandConstant('{app}\desktop-host.json'));
    RemoveOwned(StartKey, ProductName, '"' + ExpandConstant('{app}\AfterHours.exe') + '" --startup');
  end;
end;
