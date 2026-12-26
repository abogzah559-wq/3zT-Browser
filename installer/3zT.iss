; 3zT Browser - Windows installer (Inno Setup 6.6 or newer, for the dark wizard)
; build: ISCC installer\3zT.iss /DAppVersion=<version from package.json> (CI passes it)
; expects the app folder in dist\3zT (made by scripts\build_win.py)

#ifndef AppVersion
  #define AppVersion "0.0.0"
#endif
#define AppExe "3zT.exe"
; same keys the browser writes when it registers itself (src/main.js: registerBrowser)
#define AppKey "Software\Clients\StartMenuInternet\3zT Browser"
#define ProgId "3zTBrowserHTML"
; what Windows runs once at the next sign-in
#define Once "Software\Microsoft\Windows\CurrentVersion\RunOnce"

[Setup]
AppId={{8C3D2F4E-7A1B-4E5C-9F3A-3A7B1D0E2C61}
AppName=3zT
AppVersion={#AppVersion}
AppVerName=3zT {#AppVersion}
AppPublisher=3zo
AppPublisherURL=https://github.com/abogzah559-wq/3zT-Browser
AppSupportURL=https://github.com/abogzah559-wq/3zT-Browser/issues
AppUpdatesURL=https://github.com/abogzah559-wq/3zT-Browser/releases
VersionInfoProductName=3zT Browser Setup
VersionInfoDescription=3zT Browser Setup
VersionInfoVersion={#AppVersion}
; per-user install: no admin prompt, same as Chrome's per-user install
PrivilegesRequired=lowest
DefaultDirName={localappdata}\Programs\3zT
DefaultGroupName=3zT
DisableProgramGroupPage=yes
DisableDirPage=auto
OutputDir=..\dist
OutputBaseFilename=3zT-Browser-Setup
SetupIconFile=..\assets\icon.ico
UninstallDisplayIcon={app}\{#AppExe}
UninstallDisplayName=3zT
Compression=lzma2/ultra64
SolidCompression=yes
LZMAUseSeparateProcess=yes
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
MinVersion=10.0
; dark wizard
WizardStyle=modern dark
WizardSizePercent=100
WizardImageFile=wizard.png
WizardSmallImageFile=wizard-small.png
; the setup sees by itself that 3zT is closed before it replaces a file (PrepareToInstall below). Windows' Restart Manager
; is left out: it cannot close 3zT, whose helper processes have no window, and does not see every file in use.
; (copies installed before 0.23.0 start this setup with /CLOSEAPPLICATIONS: with this filter it has nothing to ask about)
CloseApplications=no
CloseApplicationsFilter=-
RestartApplications=no
; one setup at a time: a second one, for example downloaded while a silent update runs, waits or ends
SetupMutex=3zTBrowserSetup
ShowLanguageDialog=auto

[Languages]
Name: "en"; MessagesFile: "compiler:Default.isl"
Name: "ar"; MessagesFile: "Arabic.isl"

[Messages]
en.SetupWindowTitle=3zT Browser Setup
ar.SetupWindowTitle=إعداد متصفح 3zT
en.WelcomeLabel1=Welcome to the 3zT Browser Setup
ar.WelcomeLabel1=مرحباً بك في إعداد متصفح 3zT
en.WelcomeLabel2=This will install 3zT, a light Chromium browser, on your computer.%n%nYour Chrome bookmarks, look and extensions can be brought over the first time it opens.
ar.WelcomeLabel2=بيتم تثبيت 3zT، متصفح خفيف مبني على كروميوم.%n%nتقدر تنقل مفضلة كروم وإضافاته أول ما تفتحه.

[CustomMessages]
en.InUse=The new version could not be put in place: another program is using this folder. Close it and run this setup again.
ar.InUse=ما قدرنا نركّب النسخة الجديدة: فيه برنامج ثاني يستخدم هذا المجلد. أقفله وشغّل التثبيت مرة ثانية.
en.IsOpen=3zT is open. Close it, then press OK.%n%nIf it is closed and you still see this, restart the computer and run this setup again.
ar.IsOpen=متصفح 3zT مفتوح. أقفله، وبعدها اضغط موافق.%n%nلو كان مقفلاً وطلعت لك الرسالة من جديد، أعد تشغيل الجهاز وشغّل التثبيت مرة ثانية.
en.StillOpen=3zT is still open, so nothing was changed. Close it and run this setup again.
ar.StillOpen=متصفح 3zT لسه مفتوح، فما تغيّر شي. أقفله وشغّل التثبيت مرة ثانية.

[Tasks]
Name: "desktopicon"; Description: "{cm:CreateDesktopIcon}"; GroupDescription: "{cm:AdditionalIcons}"

[InstallDelete]
Type: filesandordirs; Name: "{app}\resources\app.old"
Type: filesandordirs; Name: "{app}\resources\app.setup"

; 3zT's own code goes in beside the one in use and takes its place at the end (SwapApp below): files a version no
; longer has do not stay behind, and the browser opened meanwhile still finds its code, which waits for this setup
; (not in app.next: the browser clears that folder when it starts)
[Files]
Source: "..\dist\3zT\*"; DestDir: "{app}"; Excludes: "\resources\app"; Flags: ignoreversion recursesubdirs createallsubdirs
Source: "..\dist\3zT\resources\app\*"; DestDir: "{app}\resources\app.setup"; Flags: ignoreversion recursesubdirs createallsubdirs

[Icons]
Name: "{autoprograms}\3zT"; Filename: "{app}\{#AppExe}"; AppUserModelID: "com.3zo.3ztbrowser"
Name: "{autodesktop}\3zT"; Filename: "{app}\{#AppExe}"; Tasks: desktopicon; AppUserModelID: "com.3zo.3ztbrowser"

[Registry]
; let Windows list 3zT as a browser (Settings > Default apps). The user still picks the default himself.
Root: HKCU; Subkey: "Software\Classes\{#ProgId}"; ValueType: string; ValueData: "3zT HTML Document"; Flags: uninsdeletekey
Root: HKCU; Subkey: "Software\Classes\{#ProgId}\DefaultIcon"; ValueType: string; ValueData: """{app}\{#AppExe}"",0"
Root: HKCU; Subkey: "Software\Classes\{#ProgId}\shell\open\command"; ValueType: string; ValueData: """{app}\{#AppExe}"" ""%1"""
Root: HKCU; Subkey: "Software\Classes\{#ProgId}\Application"; ValueType: string; ValueName: "ApplicationName"; ValueData: "3zT"
Root: HKCU; Subkey: "Software\Classes\{#ProgId}\Application"; ValueType: string; ValueName: "ApplicationIcon"; ValueData: """{app}\{#AppExe}"",0"
Root: HKCU; Subkey: "{#AppKey}"; ValueType: string; ValueData: "3zT"; Flags: uninsdeletekey
Root: HKCU; Subkey: "{#AppKey}\DefaultIcon"; ValueType: string; ValueData: """{app}\{#AppExe}"",0"
Root: HKCU; Subkey: "{#AppKey}\shell\open\command"; ValueType: string; ValueData: """{app}\{#AppExe}"""
Root: HKCU; Subkey: "{#AppKey}\Capabilities"; ValueType: string; ValueName: "ApplicationName"; ValueData: "3zT"
Root: HKCU; Subkey: "{#AppKey}\Capabilities"; ValueType: string; ValueName: "ApplicationIcon"; ValueData: """{app}\{#AppExe}"",0"
Root: HKCU; Subkey: "{#AppKey}\Capabilities"; ValueType: string; ValueName: "ApplicationDescription"; ValueData: "A light browser built on Chromium"
Root: HKCU; Subkey: "{#AppKey}\Capabilities\StartMenu"; ValueType: string; ValueName: "StartMenuInternet"; ValueData: "3zT Browser"
Root: HKCU; Subkey: "{#AppKey}\Capabilities\URLAssociations"; ValueType: string; ValueName: "http"; ValueData: "{#ProgId}"
Root: HKCU; Subkey: "{#AppKey}\Capabilities\URLAssociations"; ValueType: string; ValueName: "https"; ValueData: "{#ProgId}"
Root: HKCU; Subkey: "{#AppKey}\Capabilities\FileAssociations"; ValueType: string; ValueName: ".htm"; ValueData: "{#ProgId}"
Root: HKCU; Subkey: "{#AppKey}\Capabilities\FileAssociations"; ValueType: string; ValueName: ".html"; ValueData: "{#ProgId}"
Root: HKCU; Subkey: "{#AppKey}\Capabilities\FileAssociations"; ValueType: string; ValueName: ".pdf"; ValueData: "{#ProgId}"
Root: HKCU; Subkey: "{#AppKey}\Capabilities\FileAssociations"; ValueType: string; ValueName: ".svg"; ValueData: "{#ProgId}"
Root: HKCU; Subkey: "{#AppKey}\Capabilities\FileAssociations"; ValueType: string; ValueName: ".webp"; ValueData: "{#ProgId}"
Root: HKCU; Subkey: "Software\RegisteredApplications"; ValueType: string; ValueName: "3zT Browser"; ValueData: "{#AppKey}\Capabilities"; Flags: uninsdeletevalue

[Run]
Filename: "{app}\{#AppExe}"; Description: "{cm:LaunchProgram,3zT}"; Flags: nowait postinstall skipifsilent

[UninstallDelete]
Type: filesandordirs; Name: "{app}\resources"

[Code]
var
  Folder, App: String;   { where 3zT goes, and the folder of its code there; empty while another setup is at work }

{ silent updates (src/updater.js): the browser writes these files in %APPDATA%\3zT Browser\update }
function UpdFile(Name: String): String;
begin
  Result := ExpandConstant('{userappdata}\3zT Browser\update\') + Name;
end;

{ a program that is running cannot be opened for writing }
function InUse(Name: String): Boolean;
var
  F: TFileStream;
begin
  Result := False;
  if not FileExists(Name) then Exit;
  try
    F := TFileStream.Create(Name, fmOpenReadWrite or fmShareDenyNone);
    F.Free;
  except
    Result := True;
  end;
end;

{ is 3zT, or one of the programs it uses, still running? }
function StillRunning(): Boolean;
var
  Tool: TFindRec;
  Dir: String;
begin
  Result := InUse(ExpandConstant('{app}\{#AppExe}'));
  Dir := ExpandConstant('{app}\resources\tools\');
  if FindFirst(Dir + '*.exe', Tool) then
  try
    repeat Result := Result or InUse(Dir + Tool.Name); until not FindNext(Tool);
  finally
    FindClose(Tool);
  end;
end;

{ nothing is replaced while 3zT runs. A silent update starts the moment the browser closes, while its processes are
  still ending: it waits up to 20 seconds, and leaves the version there as it is if they do not end (the browser tries
  again the next time it closes). A person is asked to close it, and it gets 5 seconds to end }
function PrepareToInstall(var NeedsRestart: Boolean): String;
var
  Tries: Integer;
begin
  Folder := ExpandConstant('{app}');
  App := Folder + '\resources\app';
  if WizardSilent then Tries := 100 else Tries := 0;
  while StillRunning() do
  begin
    if Tries > 0 then
    begin
      Tries := Tries - 1;
      Sleep(200);
      Continue;
    end;
    Log('3zT is still running');
    if WizardSilent or (MsgBox(CustomMessage('IsOpen'), mbInformation, MB_OKCANCEL) <> IDOK) then
    begin
      Result := CustomMessage('StillOpen');
      Exit;
    end;
    Tries := 25;
  end;
end;

{ the files of an installed 3zT are replaced one by one: when the computer goes off in between, old and new ones are mixed, and
  3zT may not start. Windows then runs this setup again at the next sign-in, silently, and it begins from the start. Not when
  3zT was uninstalled meanwhile }
function Installed(Dir: String): Boolean;
begin
  Result := FileExists(Dir + '\unins000.dat');
end;

function InitializeSetup(): Boolean;
var
  Dir: String;
begin
  Dir := ExpandConstant('{param:resume|}');
  Result := (Dir = '') or Installed(Dir);
end;

procedure ResumeLater();
begin
  if Installed(Folder) then
    RegWriteStringValue(HKCU, '{#Once}', '3zT Setup', '"' + ExpandConstant('{srcexe}') + '" /VERYSILENT /SUPPRESSMSGBOXES /NORESTART /SP- /NOCANCEL /resume="' + Folder + '"');
end;

procedure CurUninstallStepChanged(CurUninstallStep: TUninstallStep);
begin
  if CurUninstallStep = usUninstall then RegDeleteValue(HKCU, '{#Once}', '3zT Setup');
end;

{ no other setup is running from here on (SetupMutex) }
procedure InitializeWizard();
begin
  Folder := WizardDirValue;
end;

{ a folder can be held for a moment by a copy of the browser that is closing, or by an antivirus }
function MoveFolder(Source, Dest: String): Boolean;
var
  I: Integer;
begin
  for I := 1 to 60 do
  begin
    Result := RenameFile(Source, Dest);
    if Result then Exit;
    Sleep(250);
  end;
end;

{ the new code, when it is complete, takes the place of the old one. A folder that is in use stays as it is: the
  browser opens with it, and tries again when it closes }
function SwapApp(): Boolean;
begin
  Result := FileExists(App + '.setup\package.json') and FileExists(App + '.setup\src\boot.js');
  if Result and DirExists(App) then Result := MoveFolder(App, App + '.old');
  if Result and not MoveFolder(App + '.setup', App) then
  begin
    MoveFolder(App + '.old', App);
    Result := False;
  end;
  if Result then DelTree(App + '.old', True, True, True)
  else if not WizardSilent then MsgBox(CustomMessage('InUse') + #13#10#13#10 + App, mbError, MB_OK);
end;

procedure CurStepChanged(CurStep: TSetupStep);
begin
  if CurStep = ssInstall then
  begin
    { a copy opened from now on waits (src/installing.js), also when a person runs this setup }
    if DirExists(ExpandConstant('{userappdata}\3zT Browser')) then ForceDirectories(UpdFile(''));
    SaveStringToFile(UpdFile('installing.lock'), '', False);
    ResumeLater();
  end;
  if CurStep = ssPostInstall then
  begin
    if SwapApp() then DeleteFile(UpdFile('pending.json'));
    RegDeleteValue(HKCU, '{#Once}', '3zT Setup');
    { from here on 3zT starts normally: a person may leave the last page of this setup open }
    DeleteFile(UpdFile('installing.lock'));
  end;
end;

{ the very end, also after an error: the browser may start again, and does if it was opened while files were copied }
procedure DeinitializeSetup();
var
  Params: AnsiString;
  Code: Integer;
begin
  if Folder = '' then Exit;
  DeleteFile(UpdFile('installing.lock'));
  if not LoadStringFromFile(UpdFile('relaunch.flag'), Params) then Exit;
  DeleteFile(UpdFile('relaunch.flag'));
  Exec(Folder + '\{#AppExe}', UTF8Decode(Params), '', SW_SHOWNORMAL, ewNoWait, Code);
end;
