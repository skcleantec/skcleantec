# 청소비서 미소 연동 — 새 버전 받기 (10분마다 조용히 실행)
# 새 버전이 있으면 확장 폴더 파일만 바꾼다. 미소 창 위쪽 「업데이트」를 누르면 크롬에 반영된다.
$ErrorActionPreference = 'Stop'
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
$Base = 'https://raw.githubusercontent.com/skcleantec/skcleantec/staging/tools/miso-extension/dist'
$Root = Join-Path $env:LOCALAPPDATA 'Cbiseo\MisoExtension'
$Ext = Join-Path $Root 'extension'
$Log = Join-Path $Root 'update.log'
function Write-Log($m) {
  try { Add-Content -Path $Log -Value ('{0} {1}' -f (Get-Date -Format 's'), $m) -Encoding UTF8 } catch {}
}
$tmp = $null
try {
  New-Item -ItemType Directory -Force -Path $Ext | Out-Null
  $resp = Invoke-WebRequest -Uri ($Base + '/latest.json?t=' + [DateTimeOffset]::UtcNow.ToUnixTimeSeconds()) -UseBasicParsing -TimeoutSec 20
  $latest = [string]$resp.Content | ConvertFrom-Json
  if (-not $latest.version -or -not $latest.zip -or -not $latest.sha256) { Write-Log 'latest.json 형식 이상'; return }
  $mf = Join-Path $Ext 'manifest.json'
  $cur = ''
  if (Test-Path $mf) { $cur = (Get-Content $mf -Raw -Encoding UTF8 | ConvertFrom-Json).version }
  if ($cur -eq $latest.version) { return }
  $tmp = Join-Path $env:TEMP ('cbmiso-' + [guid]::NewGuid().ToString('N'))
  New-Item -ItemType Directory -Path $tmp | Out-Null
  $zip = Join-Path $tmp 'ext.zip'
  # 막 올린 파일은 GitHub 쪽에 잠깐 「없음」으로 남아 있을 수 있어 주소 끝에 매번 다른 값을 붙인다
  Invoke-WebRequest -Uri ($Base + '/' + $latest.zip + '?t=' + [DateTimeOffset]::UtcNow.ToUnixTimeSeconds()) -OutFile $zip -UseBasicParsing -TimeoutSec 90
  $hash = (Get-FileHash $zip -Algorithm SHA256).Hash.ToLower()
  if ($hash -ne ([string]$latest.sha256).ToLower()) { Write-Log '받은 파일이 깨졌음 — 다음에 다시'; return }
  $out = Join-Path $tmp 'x'
  Expand-Archive -Path $zip -DestinationPath $out -Force
  if (-not (Test-Path (Join-Path $out 'manifest.json'))) { Write-Log 'zip 안에 manifest.json 없음'; return }
  # manifest.json 은 맨 마지막에 바꾼다 (확장이 버전 바뀜을 보고 「업데이트」를 띄우므로)
  Get-ChildItem -Path $out -Recurse -File -Name | Where-Object { $_ -ne 'manifest.json' } | ForEach-Object {
    $dst = Join-Path $Ext $_
    New-Item -ItemType Directory -Force -Path (Split-Path $dst) | Out-Null
    Copy-Item (Join-Path $out $_) $dst -Force
  }
  Copy-Item (Join-Path $out 'manifest.json') $mf -Force
  Write-Log ('업데이트 ' + $cur + ' -> ' + $latest.version)
} catch {
  Write-Log ('오류: ' + $_.Exception.Message)
} finally {
  if ($tmp -and (Test-Path $tmp)) { Remove-Item $tmp -Recurse -Force -ErrorAction SilentlyContinue }
}
