#!/bin/bash
# 청소비서 숨고·미소 연동 — 맥용 처음 설치 (터미널에 한 줄 붙여넣어 실행)
#   curl -fsSL https://raw.githubusercontent.com/skcleantec/skcleantec/staging/tools/ext-mac/install.sh | bash
# 하는 일: 확장 파일 받기 → 10분마다 새 버전 확인 등록 → 크롬이 새 버전을 바로 받게 연결
# 지우기:  curl -fsSL .../tools/ext-mac/install.sh | bash -s uninstall
set -u
RAW='https://raw.githubusercontent.com/skcleantec/skcleantec/staging/tools'
HOME_DIR="$HOME/Cbiseo"
NMH_DIR="$HOME/Library/Application Support/Google/Chrome/NativeMessagingHosts"
LA_DIR="$HOME/Library/LaunchAgents"
MODE="${1:-install}"

# 이름 | 폴더 | 확장 ID | 한글 이름
ITEMS='soomgo|SoomgoExtension|kjlmpnjcbcelfmabkbopfbepjjcnbjdf|숨고 연동
miso|MisoExtension|lgbfejcdckmcpahidbekmkldgelbdcil|미소 연동'

say() { printf '%s\n' "$*"; }

write_update() { # $1 이름 $2 뿌리 폴더
  cat > "$2/update.sh" <<UPD
#!/bin/bash
# 청소비서 $1 연동 — 새 버전 받기 (10분마다 조용히 실행). 새 버전이면 확장 폴더 파일만 바꾼다.
NAME='$1'
ROOT='$2'
BASE='$RAW/$1-extension/dist'
UPD
  cat >> "$2/update.sh" <<'UPD'
EXT="$ROOT/extension"
LOG="$ROOT/update.log"
SOURCES="$BASE/latest.json"
[ "$NAME" = miso ] && SOURCES="https://auto.skcleantec.com/api/v1/ext/miso/latest $BASE/latest.json"
log() { printf '%s %s\n' "$(date '+%Y-%m-%dT%H:%M:%S')" "$*" >> "$LOG" 2>/dev/null; }
field() { printf '%s' "$1" | tr -d '\n\r' | sed -nE "s/.*\"$2\"[[:space:]]*:[[:space:]]*\"([^\"]*)\".*/\1/p"; }
vernum() { local n=0 x; local IFS=.; for x in $1; do x=$((10#${x:-0})); n=$((n * 1000 + x)); done; echo "$n"; }
sha() { if command -v shasum >/dev/null 2>&1; then shasum -a 256 "$1" | cut -d' ' -f1; else sha256sum "$1" | cut -d' ' -f1; fi; }
mkdir -p "$EXT"
VER="${1:-}"; ZIP="${2:-}"; SHA="${3:-}"
if [ -z "$VER" ] || [ -z "$ZIP" ] || [ -z "$SHA" ]; then
  VER=''
  for u in $SOURCES; do
    j="$(curl -fsSL --max-time 20 -A "cbiseo-$NAME-updater" "$u" 2>/dev/null)" || continue
    VER="$(field "$j" version)"; ZIP="$(field "$j" zip)"; SHA="$(field "$j" sha256)"
    [ -n "$VER" ] && break
  done
fi
[ -z "$VER" ] && { log '새 버전 정보를 못 읽음 — 다음에 다시'; exit 0; }
printf '%s' "$VER" | grep -Eq '^[0-9.]{3,20}$' || { log 'latest.json 형식 이상'; exit 0; }
printf '%s' "$ZIP" | grep -Eq "^$NAME-extension-[0-9.]+\.zip$" || { log 'latest.json 형식 이상'; exit 0; }
printf '%s' "$SHA" | grep -Eq '^[0-9a-fA-F]{64}$' || { log 'latest.json 형식 이상'; exit 0; }
CUR=''
[ -f "$EXT/manifest.json" ] && CUR="$(field "$(cat "$EXT/manifest.json")" version)"
# 같은 판이거나 캐시에 남은 예전 판이면 그대로 둔다 (거꾸로 내려가지 않게)
if [ -n "$CUR" ] && [ "$(vernum "$VER")" -le "$(vernum "$CUR")" ]; then exit 0; fi
TMP="$(mktemp -d "${TMPDIR:-/tmp}/cb$NAME.XXXXXX")" || exit 0
trap 'rm -rf "$TMP"' EXIT
curl -fsSL --max-time 90 -o "$TMP/ext.zip" "$BASE/$ZIP" || { log '받기 실패 — 다음에 다시'; exit 0; }
[ "$(sha "$TMP/ext.zip" | tr 'A-F' 'a-f')" = "$(printf '%s' "$SHA" | tr 'A-F' 'a-f')" ] || { log '받은 파일이 깨졌음 — 다음에 다시'; exit 0; }
mkdir "$TMP/x" && unzip -q -o "$TMP/ext.zip" -d "$TMP/x" || { log '압축 풀기 실패'; exit 0; }
[ -f "$TMP/x/manifest.json" ] || { log 'zip 안에 manifest.json 없음'; exit 0; }
# manifest.json 은 맨 마지막에 바꾼다 (확장이 버전 바뀜을 보고 새 판으로 넘어가므로)
( cd "$TMP/x" && find . -type f ! -path './manifest.json' -print ) | while IFS= read -r f; do
  mkdir -p "$EXT/$(dirname "$f")" && cp -f "$TMP/x/$f" "$EXT/$f"
done
cp -f "$TMP/x/manifest.json" "$EXT/manifest.json"
log "업데이트 $CUR -> $VER"
UPD
  chmod +x "$2/update.sh"
}

write_host() { # $1 이름 $2 뿌리 폴더
  cat > "$2/host.sh" <<HST
#!/bin/bash
# 청소비서 $1 연동 — 크롬 확장이 「새 버전 바로 받아줘」 할 때 실행되는 도우미. 요청 한 개를 처리하고 끝난다.
NAME='$1'
ROOT='$2'
HST
  cat >> "$2/host.sh" <<'HST'
reply() { # 영문·숫자만 들어 있는 짧은 답
  local s="$1" n=${#1}
  printf "$(printf '\\%03o\\%03o\\%03o\\%03o' $((n & 255)) $(((n >> 8) & 255)) $(((n >> 16) & 255)) $(((n >> 24) & 255)))"
  printf '%s' "$s"
}
field() { printf '%s' "$1" | sed -nE "s/.*\"$2\"[[:space:]]*:[[:space:]]*\"([^\"]*)\".*/\1/p"; }
len="$(dd bs=1 count=4 2>/dev/null | od -An -tu4 | tr -d ' \n')"
case "$len" in '' | *[!0-9]*) exit 0 ;; esac
[ "$len" -le 0 ] || [ "$len" -gt 65536 ] && exit 0
msg="$(dd bs=1 count="$len" 2>/dev/null)"
printf '%s %s\n' "$(date '+%Y-%m-%dT%H:%M:%S')" start >> "$ROOT/host.log" 2>/dev/null
[ "$(field "$msg" cmd)" = update ] || { reply '{"ok":false,"error":"unknown"}'; exit 0; }
v="$(field "$msg" version)"; z="$(field "$msg" zip)"; h="$(field "$msg" sha256)"
if printf '%s' "$v" | grep -Eq '^[0-9.]{3,20}$' && printf '%s' "$z" | grep -Eq "^$NAME-extension-[0-9.]+\.zip$" && printf '%s' "$h" | grep -Eq '^[0-9a-fA-F]{64}$'; then
  /bin/bash "$ROOT/update.sh" "$v" "$z" "$h" >/dev/null 2>&1 </dev/null
else
  /bin/bash "$ROOT/update.sh" >/dev/null 2>&1 </dev/null
fi
ver=''
[ -f "$ROOT/extension/manifest.json" ] && ver="$(field "$(tr -d '\n\r' < "$ROOT/extension/manifest.json")" version)"
printf '%s' "$ver" | grep -Eq '^[0-9.]*$' || ver=''
printf '%s %s\n' "$(date '+%Y-%m-%dT%H:%M:%S')" "done $ver" >> "$ROOT/host.log" 2>/dev/null
reply "{\"ok\":true,\"version\":\"$ver\"}"
HST
  chmod +x "$2/host.sh"
}

uid="$(id -u)"
fail=0
while IFS='|' read -r name dir extid label; do
  [ -n "$name" ] || continue
  root="$HOME_DIR/$dir"
  host="com.cbiseo.${name}_updater"
  agent="com.cbiseo.${name}-extension-update"
  plist="$LA_DIR/$agent.plist"

  if [ "$MODE" = uninstall ]; then
    launchctl bootout "gui/$uid/$agent" >/dev/null 2>&1 || launchctl unload "$plist" >/dev/null 2>&1
    rm -f "$plist" "$NMH_DIR/$host.json"
    say "· $label: 자동 받기를 껐습니다. 확장은 크롬 확장 화면에서 「삭제」를 눌러 주세요. (폴더: $root)"
    continue
  fi

  say ''
  say "■ 청소비서 $label"
  mkdir -p "$root/extension" || { say '  폴더를 만들지 못했습니다.'; fail=1; continue; }
  write_update "$name" "$root"
  write_host "$name" "$root"

  say '  1) 확장 파일을 받는 중...'
  /bin/bash "$root/update.sh"
  if [ ! -f "$root/extension/manifest.json" ]; then
    say "     받지 못했습니다. 인터넷 연결을 확인하고 다시 실행해 주세요. (기록: $root/update.log)"
    fail=1
    continue
  fi
  ver="$(tr -d '\n\r' < "$root/extension/manifest.json" | sed -nE 's/.*"version"[[:space:]]*:[[:space:]]*"([^"]*)".*/\1/p')"
  say "     받음: 버전 $ver"

  say '  2) 10분마다 새 버전을 확인하도록 등록하는 중...'
  if command -v launchctl >/dev/null 2>&1 && mkdir -p "$LA_DIR"; then
    cat > "$plist" <<PL
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
  <key>Label</key><string>$agent</string>
  <key>ProgramArguments</key><array><string>/bin/bash</string><string>$root/update.sh</string></array>
  <key>StartInterval</key><integer>600</integer>
  <key>RunAtLoad</key><true/>
</dict></plist>
PL
    launchctl bootout "gui/$uid/$agent" >/dev/null 2>&1
    if launchctl bootstrap "gui/$uid" "$plist" >/dev/null 2>&1 || launchctl load -w "$plist" >/dev/null 2>&1; then
      say '     등록됨'
    else
      say '     등록 실패 — 새 버전은 이 설치 명령을 다시 실행하면 받아집니다.'
    fi
  else
    say '     등록 건너뜀 (맥이 아닌 것 같습니다)'
  fi

  say '  3) 크롬이 새 버전을 바로 받을 수 있게 연결하는 중...'
  if mkdir -p "$NMH_DIR"; then
    cat > "$NMH_DIR/$host.json" <<NM
{
  "name": "$host",
  "description": "Cbiseo $name extension updater",
  "path": "$root/host.sh",
  "type": "stdio",
  "allowed_origins": ["chrome-extension://$extid/"]
}
NM
    say '     연결됨'
  else
    say '     연결 실패 — 새 버전은 10분마다 자동으로 받아집니다.'
  fi
done <<ITEMS_END
$ITEMS
ITEMS_END

[ "$MODE" = uninstall ] && exit 0
[ "$fail" = 1 ] && { say ''; say '일부를 설치하지 못했습니다. 위 안내를 보고 다시 실행해 주세요.'; exit 1; }

command -v pbcopy >/dev/null 2>&1 && printf '%s' "$HOME_DIR/SoomgoExtension/extension" | pbcopy
cat <<END

■ 크롬에 넣기 (처음 한 번만, 숨고·미소 각각)
  ① 크롬 주소창에  chrome://extensions  입력
  ② 오른쪽 위 「개발자 모드」 스위치를 켭니다
  ③ 왼쪽 위 「압축해제된 확장 프로그램을 로드합니다」를 누릅니다
  ④ 폴더 고르는 창에서 Command+Shift+G 를 누르고 아래 폴더 주소를 붙여넣은 뒤 Enter → 「선택」
       숨고: $HOME_DIR/SoomgoExtension/extension   (이 주소는 이미 복사해 두었습니다)
       미소: $HOME_DIR/MisoExtension/extension
  ⑤ ③~④를 한 번 더 해서 두 개 모두 넣습니다
  ⑥ 크롬을 완전히 껐다가(Command+Q) 다시 켭니다 — 새 버전 바로 받기 연결이 이때 붙습니다

- 새 버전은 몇 분 안에 저절로 받아집니다.
- 크롬을 켤 때 「개발자 모드 확장 프로그램 사용 중지」 안내가 뜨면 X 로 닫으면 됩니다 (끄지 마세요).
END
