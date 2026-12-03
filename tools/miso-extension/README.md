# 청소비서 미소 연동 (크롬 확장)

미소 파트너 웹을 CRM 옆에 좁게 띄우고, CRM에서 정보 갖고오기·방 열기·보내기를 하게 하는 크롬 확장.
숨고 연동(`tools/soomgo-bridge`)과 완전히 따로다. 이 폴더만 고친다.

- `extension/` — 확장 원본. 크롬 웹 스토어(목록에 안 보임)에 올리는 것과 같은 내용.
  - 새 버전: `manifest.json` 의 version 을 올리고 폴더를 zip 으로 묶어 개발자 대시보드에 올린다.
  - 개발용으로 폴더째 「압축해제된 확장 프로그램 로드」 해서 시험할 수 있다(localhost 는 빠져 있음).
- `extension-id.txt` — 웹 스토어가 정해 준 32자 확장 ID. 등록 후 채운다.
- `installer/miso-extension.iss` — 마케터 PC 설치 파일. 크롬 정책 `ExtensionInstallForcelist` 에
  `<ID>;https://clients2.google.com/service/update2/crx` 를 넣어 자동 설치·자동 업데이트.
  관리자 권한 필요(설치 때 한 번). 제거하면 규칙도 지운다.
- 빌드: 태그 `miso-extension-v1.0.0` 을 올리면 GitHub Actions(`miso-extension-release.yml`)가 Setup.exe 를 만든다.

개인정보 처리방침: https://www.cbiseo.com/privacy/miso-extension.html

## 웹 스토어 없이 배포 (지금 방식, 2026-12-03~)
업데이트가 잦은 동안은 심사를 기다리지 않도록 폴더 설치 + 자동 받기 도우미로 배포한다. 기능이 굳으면 웹 스토어판으로 옮긴다.
- 새 버전 내기: `extension/manifest.json` 버전 올리기 → `./publish.sh` (dist 만들기 → staging 푸시 → jsDelivr 캐시 비우기). 각 PC가 30초~1분 안에 받고, 미소 창 위쪽이 「업데이트」로 바뀐다.
- 받는 곳: jsDelivr (`cdn.jsdelivr.net/gh/skcleantec/skcleantec@staging/tools/miso-extension/dist`). GitHub raw 는 지역 캐시가 5분이라 쓰지 않는다. 더 높은 판일 때만 받는다(캐시에 남은 예전 판으로 내려가지 않게).
- 처음 설치: `dist/MisoExtension-Install.zip` (CRM 「미소 웹 설치」 줄의 「설치 묶음 받기」) → 압축 풀고 `install.bat` → chrome://extensions 에서 「압축해제된 확장 프로그램 로드」로 `%LOCALAPPDATA%\Cbiseo\MisoExtension\extension` 선택.
- 도우미: 확장이 30초마다 jsDelivr 의 `dist/latest.json` 을 보고 새 버전이면 네이티브 도우미(`com.cbiseo.miso_updater` → `host.ps1` → `update.ps1`)를 불러 바로 받는다. 예비로 작업 스케줄러 `CbiseoMisoExtensionUpdate` (10분마다). 기록은 `%LOCALAPPDATA%\Cbiseo\MisoExtension\update.log`. 끄기: `제거-uninstall.bat`.
- 폴더판 확장 ID 는 manifest `key` 로 고정: `extension-id-folder.txt` (웹 스토어판 ID 는 `extension-id.txt`). 스토어에 올릴 때는 `key`·`nativeMessaging`·cdn.jsdelivr.net 권한을 빼고 올린다.
