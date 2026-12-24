; Windows installer (Inno Setup 6). Built by .github/workflows/build.yml:
;   iscc /DAppVersion=1.1.0 /DSrcDir=..\dist\win-x64 installer\VHFContestTrainer.iss
#ifndef AppVersion
  #define AppVersion "1.5.10"
#endif
#ifndef SrcDir
  #define SrcDir "..\dist\win-x64"
#endif

[Setup]
AppId={{6B1F3C2E-8A4D-4E7B-9C51-1C8E7A0D2F44}
AppName=VHF Contest Trainer
AppVersion={#AppVersion}
AppPublisher=IC8TEM
DefaultDirName={autopf}\VHF Contest Trainer
DefaultGroupName=VHF Contest Trainer
DisableProgramGroupPage=yes
OutputDir=..\dist
OutputBaseFilename=VHFContestTrainer-Setup-{#AppVersion}
Compression=lzma2/fast
SolidCompression=no
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
PrivilegesRequired=lowest
PrivilegesRequiredOverridesAllowed=dialog
UninstallDisplayIcon={app}\VHFContestTrainer.exe
WizardStyle=modern

[Languages]
Name: "it"; MessagesFile: "compiler:Languages\Italian.isl"
Name: "en"; MessagesFile: "compiler:Default.isl"

[Tasks]
Name: "desktopicon"; Description: "{cm:CreateDesktopIcon}"; GroupDescription: "{cm:AdditionalIcons}"

[Files]
Source: "{#SrcDir}\VHFContestTrainer.exe"; DestDir: "{app}"; Flags: ignoreversion
Source: "..\app\LEGGIMI.md"; DestDir: "{app}"; Flags: ignoreversion
Source: "..\app\web\models\DEEPCW_LICENSE.txt"; DestDir: "{app}"; Flags: ignoreversion

[Icons]
Name: "{group}\VHF Contest Trainer"; Filename: "{app}\VHFContestTrainer.exe"
Name: "{group}\Leggimi"; Filename: "{app}\LEGGIMI.md"
Name: "{group}\{cm:UninstallProgram,VHF Contest Trainer}"; Filename: "{uninstallexe}"
Name: "{autodesktop}\VHF Contest Trainer"; Filename: "{app}\VHFContestTrainer.exe"; Tasks: desktopicon

[Run]
Filename: "{app}\VHFContestTrainer.exe"; Description: "{cm:LaunchProgram,VHF Contest Trainer}"; Flags: nowait postinstall skipifsilent
