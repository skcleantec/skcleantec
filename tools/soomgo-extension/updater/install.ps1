# 청소비서 숨고 연동 — 처음 설치
$ErrorActionPreference = 'Stop'
$Root = Join-Path $env:LOCALAPPDATA 'Cbiseo\SoomgoExtension'
$Ext = Join-Path $Root 'extension'
New-Item -ItemType Directory -Force -Path $Ext | Out-Null
Copy-Item (Join-Path $PSScriptRoot 'update.ps1') (Join-Path $Root 'update.ps1') -Force
Copy-Item (Join-Path $PSScriptRoot 'run-hidden.vbs') (Join-Path $Root 'run-hidden.vbs') -Force
Copy-Item (Join-Path $PSScriptRoot 'host.bat') (Join-Path $Root 'host.bat') -Force
Copy-Item (Join-Path $PSScriptRoot 'host.ps1') (Join-Path $Root 'host.ps1') -Force
Get-ChildItem $Root -Recurse -File | Unblock-File -ErrorAction SilentlyContinue

Write-Host ''
Write-Host '1) 확장 파일을 받는 중...' -ForegroundColor Cyan
& (Join-Path $Root 'update.ps1')
if (-not (Test-Path (Join-Path $Ext 'manifest.json'))) {
  Write-Host '확장 파일을 받지 못했습니다. 인터넷 연결을 확인하고 다시 실행해 주세요.' -ForegroundColor Red
  Write-Host ('기록: ' + (Join-Path $Root 'update.log'))
  exit 1
}
$ver = (Get-Content (Join-Path $Ext 'manifest.json') -Raw -Encoding UTF8 | ConvertFrom-Json).version
Write-Host ('   받음: 버전 ' + $ver) -ForegroundColor Green

Write-Host '2) 10분마다 새 버전을 확인하도록 등록하는 중...' -ForegroundColor Cyan
try {
  $vbs = Join-Path $Root 'run-hidden.vbs'
  $ps = Join-Path $Root 'update.ps1'
  $action = New-ScheduledTaskAction -Execute 'wscript.exe' -Argument ('"{0}" "{1}"' -f $vbs, $ps)
  try {
    $trigger = New-ScheduledTaskTrigger -Once -At (Get-Date).AddMinutes(1) -RepetitionInterval (New-TimeSpan -Minutes 10)
  } catch {
    $trigger = New-ScheduledTaskTrigger -Once -At (Get-Date).AddMinutes(1) -RepetitionInterval (New-TimeSpan -Minutes 10) -RepetitionDuration (New-TimeSpan -Days 3650)
  }
  $settings = New-ScheduledTaskSettingsSet -StartWhenAvailable -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -ExecutionTimeLimit (New-TimeSpan -Minutes 5)
  Register-ScheduledTask -TaskName 'CbiseoSoomgoExtensionUpdate' -Action $action -Trigger $trigger -Settings $settings -Description '청소비서 숨고 연동 확장 새 버전 받기' -Force | Out-Null
  Write-Host '   등록됨' -ForegroundColor Green
} catch {
  Write-Host ('   등록 실패: ' + $_.Exception.Message) -ForegroundColor Yellow
  Write-Host '   새 버전은 이 install.bat 을 다시 실행하면 받아집니다.' -ForegroundColor Yellow
}

Write-Host '3) 크롬이 새 버전을 바로 받을 수 있게 연결하는 중...' -ForegroundColor Cyan
try {
  # 확장 ID 는 manifest 의 key 로 고정되어 있다 (tools/soomgo-extension/extension-id-folder.txt)
  $extId = 'kjlmpnjcbcelfmabkbopfbepjjcnbjdf'
  $hostJson = Join-Path $Root 'com.cbiseo.soomgo_updater.json'
  $hostObj = [ordered]@{
    name = 'com.cbiseo.soomgo_updater'
    description = 'Cbiseo Soomgo extension updater'
    path = (Join-Path $Root 'host.bat')
    type = 'stdio'
    allowed_origins = @('chrome-extension://' + $extId + '/')
  }
  [IO.File]::WriteAllText($hostJson, (ConvertTo-Json $hostObj), (New-Object Text.UTF8Encoding($false)))
  $regPath = 'HKCU:\Software\Google\Chrome\NativeMessagingHosts\com.cbiseo.soomgo_updater'
  New-Item -Path $regPath -Force | Out-Null
  Set-Item -Path $regPath -Value $hostJson
  Write-Host '   연결됨' -ForegroundColor Green
} catch {
  Write-Host ('   연결 실패: ' + $_.Exception.Message) -ForegroundColor Yellow
  Write-Host '   새 버전은 10분마다 자동으로 받아집니다.' -ForegroundColor Yellow
}

try { Set-Clipboard -Value $Ext } catch {}
Write-Host ''
Write-Host '4) 크롬에 넣기 (처음 한 번만)' -ForegroundColor Cyan
Write-Host '   ① 크롬 확장 화면을 엽니다 (지금 저절로 열어 봅니다. 안 열리면 주소창에  chrome://extensions  입력)'
Write-Host '   ② 오른쪽 위 「개발자 모드」 스위치를 켭니다'
Write-Host '   ③ 왼쪽 위 「압축해제된 확장 프로그램을 로드합니다」를 누릅니다'
Write-Host '   ④ 폴더 고르는 창 위쪽 주소칸을 누르고 Ctrl+V(붙여넣기) → Enter → 「폴더 선택」'
Write-Host ('      폴더: ' + $Ext) -ForegroundColor Green
Write-Host '      (이 폴더 주소는 이미 복사해 두었습니다)'
Write-Host '   ⑤ 목록에 「청소비서 숨고 연동」이 생기면 끝입니다'
Write-Host ''
Write-Host '5) 청소비서 CRM 에서 쓰기' -ForegroundColor Cyan
Write-Host '   ① 청소비서 CRM 화면을 새로고침(F5) 합니다'
Write-Host '   ② 위쪽 「숨고 연동」을 켜면 옆에 숨고 창이 뜹니다'
Write-Host '   ③ 브랜드마다 처음 한 번은 숨고 로그인이 필요할 수 있습니다'
Write-Host '      - 설정 → 숨고에 이메일 계정을 넣어 두었으면 저절로 로그인합니다'
Write-Host '      - 카카오 로그인 계정은 숨고 창에서 「카카오로 시작하기」를 직접 눌러 주세요'
Write-Host '      - 한 번 로그인하면 기억해서, 다음부터 브랜드를 바꿔도 다시 로그인하지 않습니다'
Write-Host ''
Write-Host '- 새 버전은 몇 분 안에 저절로 받아지고, 숨고 일을 하고 있지 않을 때 스스로 바뀝니다.'
Write-Host '- 크롬을 켤 때 「개발자 모드 확장 프로그램 사용 중지」 안내가 뜨면 X 로 닫으면 됩니다 (끄지 마세요).'
try { Start-Process 'chrome.exe' 'chrome://extensions' -ErrorAction Stop } catch {}
