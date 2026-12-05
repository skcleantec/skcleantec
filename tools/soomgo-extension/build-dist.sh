#!/usr/bin/env bash
# 확장 폴더 → dist/ (업데이트 도우미가 받는 ZIP + latest.json, 설치 묶음)
set -euo pipefail
cd "$(dirname "$0")"
VER=$(python3 -c "import json;print(json.load(open('extension/manifest.json'))['version'])")
rm -f dist/SoomgoExtension-Install.zip
(cd extension && zip -qrX "../dist/soomgo-extension-$VER.zip" . -x '.*')
SHA=$(sha256sum "dist/soomgo-extension-$VER.zip" | cut -d' ' -f1)
printf '{\n  "version": "%s",\n  "zip": "soomgo-extension-%s.zip",\n  "sha256": "%s"\n}\n' "$VER" "$VER" "$SHA" > dist/latest.json
python3 - <<'PY'
import os, zipfile
with zipfile.ZipFile('dist/SoomgoExtension-Install.zip', 'w', zipfile.ZIP_DEFLATED) as z:
    for n in sorted(os.listdir('updater')):
        z.write(os.path.join('updater', n), n)  # 한글 이름은 UTF-8 표시로 저장(윈도우 탐색기에서 바로 보임)
PY
# 예전 ZIP 은 최근 3개만 남긴다(캐시에 남은 latest.json 이 가리켜도 받아지게)
ls -1 dist/soomgo-extension-*.zip | sort -V | head -n -3 | xargs -r rm -f
cat dist/latest.json
