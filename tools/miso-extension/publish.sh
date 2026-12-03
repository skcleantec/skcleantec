#!/usr/bin/env bash
# 새 버전 내기: manifest 버전을 올린 뒤 실행 → dist 만들기 → staging 푸시 → jsDelivr 캐시 비우기
set -euo pipefail
cd "$(dirname "$0")"
./build-dist.sh
cd ../..
git add -A tools/miso-extension
git add -f tools/miso-extension/dist
git -c user.name="${GIT_NAME:-Claude}" -c user.email="${GIT_EMAIL:-noreply@anthropic.com}" commit -q -m "chore(미소 연동 확장): $(python3 -c "import json;print(json.load(open('tools/miso-extension/extension/manifest.json'))['version'])") 배포 파일" || true
git pull -q --rebase origin staging
git push -q origin HEAD:staging
for f in latest.json; do
  curl -s -m 30 "https://purge.jsdelivr.net/gh/skcleantec/skcleantec@staging/tools/miso-extension/dist/$f" -o /dev/null -w "purge $f %{http_code}\n"
done
