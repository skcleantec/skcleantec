# 청소비서 미소 연동 — 새 버전 받기 (10분마다 조용히 실행)
# 새 버전이 있으면 확장 폴더 파일만 바꾼다. 미소 창 위쪽 「업데이트」를 누르면 크롬에 반영된다.
param([string]$Version = '', [string]$Zip = '', [string]$Sha256 = '')
$ErrorActionPreference = 'Stop'
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
$Base = 'https://raw.githubusercontent.com/skcleantec/skcleantec/staging/tools/miso-extension/dist'
$LatestSources = @('https://auto.skcleantec.com/api/v1/ext/miso/latest', ($Base + '/latest.json'))
$Root = Join-Path $env:LOCALAPPDATA 'Cbiseo\MisoExtension'
$Ext = Join-Path $Root 'extension'
$Log = Join-Path $Root 'update.log'
function Write-Log($m) {
  try { Add-Content -Path $Log -Value ('{0} {1}' -f (Get-Date -Format 's'), $m) -Encoding UTF8 } catch {}
}
$tmp = $null
try {
  New-Item -ItemType Directory -Force -Path $Ext | Out-Null
  # 확장이 알려 준 새 버전 정보가 있으면 그대로 쓰고, 없으면 오토봇 → GitHub raw 순서로 본다
  $latest = $null
  if ($Version -and $Zip -and $Sha256) {
    $latest = [pscustomobject]@{ version = $Version; zip = $Zip; sha256 = $Sha256 }
  } else {
    foreach ($u in $LatestSources) {
      try {
        $resp = Invoke-WebRequest -Uri $u -UseBasicParsing -TimeoutSec 20 -UserAgent 'cbiseo-miso-updater'
        $c = $resp.Content
        if ($c -is [byte[]]) { $c = [Text.Encoding]::UTF8.GetString($c) }
        $latest = [string]$c | ConvertFrom-Json
        if ($latest.version) { break }
      } catch { $latest = $null }
    }
  }
  if (-not $latest) { Write-Log '새 버전 정보를 못 읽음 — 다음에 다시'; return }
  if (-not $latest.version -or -not $latest.zip -or -not $latest.sha256 -or ($latest.zip -notmatch '^miso-extension-[0-9.]+\.zip$')) { Write-Log 'latest.json 형식 이상'; return }
  $mf = Join-Path $Ext 'manifest.json'
  $cur = ''
  if (Test-Path $mf) { $cur = (Get-Content $mf -Raw -Encoding UTF8 | ConvertFrom-Json).version }
  function VerNum($v) { $n = 0; foreach ($x in ([string]$v).Split('.')) { $i = 0; [void][int]::TryParse($x, [ref]$i); $n = $n * 1000 + $i }; return $n }
  # 같은 판이거나, 캐시에 남은 예전 판이면 그대로 둔다 (거꾸로 내려가지 않게)
  if ($cur -and (VerNum $latest.version) -le (VerNum $cur)) { return }
  $tmp = Join-Path $env:TEMP ('cbmiso-' + [guid]::NewGuid().ToString('N'))
  New-Item -ItemType Directory -Path $tmp | Out-Null
  $zip = Join-Path $tmp 'ext.zip'
  Invoke-WebRequest -Uri ($Base + '/' + $latest.zip) -OutFile $zip -UseBasicParsing -TimeoutSec 90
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
