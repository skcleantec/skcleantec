#!/usr/bin/env bash
# 새 버전 내기: manifest 버전을 올린 뒤 실행 → dist 만들기 → staging 푸시 → jsDelivr 캐시 비우기
set -euo pipefail
cd "$(dirname "$0")"
# 숨고 요청 정보 갖고오기는 고정 코드 — 승인 없이 바뀌었으면 배포하지 않는다
node ../soomgo-request-lock/lock.mjs
./build-dist.sh
cd ../..
git add -A tools/soomgo-extension
git add -f tools/soomgo-extension/dist
git -c user.name="${GIT_NAME:-Claude}" -c user.email="${GIT_EMAIL:-noreply@anthropic.com}" commit -q -m "chore(숨고 연동 확장): $(python3 -c "import json;print(json.load(open('tools/soomgo-extension/extension/manifest.json'))['version'])") 배포 파일" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" -m "Claude-Session: https://claude.ai/code/session_018ugG5LijTJCLekb58zhUpz" || true
git pull -q --rebase origin staging
git push -q origin HEAD:staging
