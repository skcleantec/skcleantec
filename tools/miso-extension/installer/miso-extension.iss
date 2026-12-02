; 청소비서 미소 연동 — 크롬 확장 자동 설치 (Inno Setup)
; 크롬에 「이 확장은 항상 설치」 규칙(ExtensionInstallForcelist)을 넣는다.
; 확장은 크롬 웹 스토어에서 받고, 새 버전도 크롬이 알아서 받는다.
; 숨고 연동(tools/soomgo-bridge)과 완전히 따로 동작한다.
;
; 빌드: ISCC /DMyAppVersion=1.0.0 /DExtId=<32자 확장 ID> miso-extension.iss

#ifndef MyAppVersion
#define MyAppVersion "1.0.0"
#endif

#ifndef ExtId
#error 확장 ID가 없습니다. /DExtId=... 로 넘겨 주세요 (extension-id.txt)
#endif

#define MyAppName "청소비서 미소 연동"
#define MyAppPublisher "청소비서"
#define MyAppURL "https://www.cbiseo.com"
#define StoreUpdateUrl "https://clients2.google.com/service/update2/crx"
#define PolicyKey "SOFTWARE\Policies\Google\Chrome\ExtensionInstallForcelist"

[Setup]
AppId={{6F1C2B7E-4D9A-4C1E-9B53-2A7D8E0C5F41}
AppName={#MyAppName}
AppVersion={#MyAppVersion}
AppVerName={#MyAppName} {#MyAppVersion}
AppPublisher={#MyAppPublisher}
AppSupportURL={#MyAppURL}
DefaultDirName={autopf}\Cbiseo\MisoExtension
DisableDirPage=yes
DisableProgramGroupPage=yes
DisableReadyPage=yes
OutputDir=..\dist
OutputBaseFilename=MisoExtension-Setup-{#MyAppVersion}
Compression=lzma2
SolidCompression=yes
WizardStyle=modern
PrivilegesRequired=admin
ArchitecturesInstallIn64BitMode=x64compatible
UninstallDisplayName={#MyAppName}

[Files]
Source: "readme.txt"; DestDir: "{app}"; DestName: "사용법.txt"; Flags: ignoreversion

#ifexist AddBackslash(CompilerPath) + "Languages\Korean.isl"
[Languages]
Name: "korean"; MessagesFile: "compiler:Languages\Korean.isl"
#endif

[Messages]
FinishedLabel=설치가 끝났습니다.%n%n크롬을 모두 닫았다가 다시 열면 「청소비서 미소 연동」이 자동으로 깔립니다. (1~2분 걸릴 수 있습니다)

[Code]
const
  ExtEntry = '{#ExtId};{#StoreUpdateUrl}';

{ 규칙 목록은 1, 2, 3 … 이름으로 이어져야 크롬이 끝까지 읽는다 }
function FindSlot(var Existing: Integer): Integer;
var
  i: Integer;
  v: String;
begin
  Existing := 0;
  i := 1;
  while RegQueryStringValue(HKLM, '{#PolicyKey}', IntToStr(i), v) do
  begin
    if Pos('{#ExtId}', v) = 1 then
      Existing := i;
    i := i + 1;
  end;
  Result := i;
end;

procedure CurStepChanged(CurStep: TSetupStep);
var
  existing, next: Integer;
begin
  if CurStep = ssPostInstall then
  begin
    next := FindSlot(existing);
    if existing > 0 then
      RegWriteStringValue(HKLM, '{#PolicyKey}', IntToStr(existing), ExtEntry)
    else
      RegWriteStringValue(HKLM, '{#PolicyKey}', IntToStr(next), ExtEntry);
  end;
end;

{ 지울 때: 우리 줄만 빼고, 뒤 번호를 한 칸씩 당겨 빈 번호가 없게 한다 }
procedure CurUninstallStepChanged(CurUninstallStep: TUninstallStep);
var
  existing, last, i: Integer;
  v: String;
begin
  if CurUninstallStep = usUninstall then
  begin
    last := FindSlot(existing) - 1;
    if existing = 0 then Exit;
    for i := existing to last - 1 do
    begin
      if RegQueryStringValue(HKLM, '{#PolicyKey}', IntToStr(i + 1), v) then
        RegWriteStringValue(HKLM, '{#PolicyKey}', IntToStr(i), v);
    end;
    RegDeleteValue(HKLM, '{#PolicyKey}', IntToStr(last));
  end;
end;
