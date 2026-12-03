#!/usr/bin/env bash
# 확장 폴더 → dist/ (업데이트 도우미가 받는 ZIP + latest.json, 설치 묶음)
set -euo pipefail
cd "$(dirname "$0")"
VER=$(python3 -c "import json;print(json.load(open('extension/manifest.json'))['version'])")
rm -f dist/miso-extension-*.zip dist/MisoExtension-Install.zip
(cd extension && zip -qrX "../dist/miso-extension-$VER.zip" . -x '.*')
SHA=$(sha256sum "dist/miso-extension-$VER.zip" | cut -d' ' -f1)
printf '{\n  "version": "%s",\n  "zip": "miso-extension-%s.zip",\n  "sha256": "%s"\n}\n' "$VER" "$VER" "$SHA" > dist/latest.json
(cd updater && zip -qrX ../dist/MisoExtension-Install.zip .)
cat dist/latest.json
