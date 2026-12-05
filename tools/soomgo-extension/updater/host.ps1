# 청소비서 숨고 연동 — 크롬 확장이 「새 버전 바로 받아줘」 할 때 실행되는 도우미 (네이티브 메시징)
# 받은 요청 한 개를 처리하고 끝난다. 표준 출력에는 크롬에게 보내는 답만 쓴다.
$ErrorActionPreference = 'Stop'
$Root = Join-Path $env:LOCALAPPDATA 'Cbiseo\SoomgoExtension'
function Write-HostLog($m) {
  try { Add-Content -Path (Join-Path $Root 'host.log') -Value ('{0} {1}' -f (Get-Date -Format 's'), $m) -Encoding UTF8 } catch {}
}
Write-HostLog 'start'
function Send-Reply($obj) {
  $json = ConvertTo-Json $obj -Compress
  $bytes = [Text.Encoding]::UTF8.GetBytes($json)
  $out = [Console]::OpenStandardOutput()
  $out.Write([BitConverter]::GetBytes([int]$bytes.Length), 0, 4)
  $out.Write($bytes, 0, $bytes.Length)
  $out.Flush()
}
try {
  $in = [Console]::OpenStandardInput()
  $lenBuf = New-Object byte[] 4
  $got = 0
  while ($got -lt 4) { $r = $in.Read($lenBuf, $got, 4 - $got); if ($r -le 0) { exit 0 }; $got += $r }
  $len = [BitConverter]::ToInt32($lenBuf, 0)
  if ($len -le 0 -or $len -gt 65536) { exit 0 }
  $buf = New-Object byte[] $len
  $got = 0
  while ($got -lt $len) { $r = $in.Read($buf, $got, $len - $got); if ($r -le 0) { break }; $got += $r }
  $msg = [Text.Encoding]::UTF8.GetString($buf, 0, $got) | ConvertFrom-Json
  if ($msg.cmd -ne 'update') { Send-Reply @{ ok = $false; error = 'unknown' }; exit 0 }
  $ps = Join-Path $Root 'update.ps1'
  $args2 = @('-NoProfile', '-ExecutionPolicy', 'Bypass', '-WindowStyle', 'Hidden', '-File', ('"' + $ps + '"'))
  $v = [string]$msg.version; $z = [string]$msg.zip; $h = [string]$msg.sha256
  if ($v -match '^[0-9.]{3,20}$' -and $z -match '^soomgo-extension-[0-9.]+\.zip$' -and $h -match '^[0-9a-fA-F]{64}$') {
    $args2 += @('-Version', $v, '-Zip', $z, '-Sha256', $h)
  }
  $p = Start-Process -FilePath 'powershell.exe' -ArgumentList $args2 -WindowStyle Hidden -Wait -PassThru
  $mf = Join-Path $Root 'extension\manifest.json'
  $ver = ''
  if (Test-Path $mf) { $ver = (Get-Content $mf -Raw -Encoding UTF8 | ConvertFrom-Json).version }
  Write-HostLog ('done ' + $ver)
  Send-Reply @{ ok = $true; version = $ver }
} catch {
  Write-HostLog ('error: ' + $_.Exception.Message)
  try { Send-Reply @{ ok = $false; error = 'failed' } } catch {}
}
