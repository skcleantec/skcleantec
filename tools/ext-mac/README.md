# 맥용 숨고·미소 연동 설치 (봇 전용 맥)

윈도우용 `tools/*-extension/updater` 와 같은 일을 맥에서 한다. 확장 원본·배포(`publish.sh`)는 그대로이고, 맥은 같은 `dist/latest.json` 을 본다.

- 설치: 맥 터미널에 한 줄
  `curl -fsSL https://raw.githubusercontent.com/skcleantec/skcleantec/staging/tools/ext-mac/install.sh | bash`
- 깔리는 곳: `~/Cbiseo/SoomgoExtension`, `~/Cbiseo/MisoExtension` (각각 `extension/`, `update.sh`, `host.sh`, `update.log`)
- 자동 받기: launchd `com.cbiseo.{soomgo,miso}-extension-update` (10분마다) + 크롬 네이티브 도우미 `com.cbiseo.{soomgo,miso}_updater` (확장이 새 버전을 보면 바로)
- 끄기: 같은 명령 끝에 `-s uninstall`
- 2026-12-15: 리눅스에서 받기·판 올리기·도우미 응답까지 시험함. 실제 맥(launchd 등록, 크롬 연결)은 아직 시험 전.
