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
