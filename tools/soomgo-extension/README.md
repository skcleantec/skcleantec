# 청소비서 숨고 연동 (크롬 확장)

숨고 고수 웹을 CRM 옆 좁은 창으로 띄우고, CRM에서 정보 갖고오기·방 열기·보내기·브랜드별 숨고 로그인 전환을 하게 하는 크롬 확장.
숨고 연동 프로그램(`tools/soomgo-bridge`)을 대신하는 방식이다. 업체 설정 「숨고 연동 방식」이 extension 인 업체만 쓴다(기존 업체는 bridge 유지).

- `extension/` — 확장 원본. 개발 중에는 chrome://extensions → 개발자 모드 → 「압축해제된 확장 프로그램 로드」로 이 폴더를 넣는다.
- `extension/soomgo-scripts.gen.js` — 숨고 화면 읽기 스크립트. **손으로 고치지 않는다.** 숨고 연동 프로그램의
  `automation/*.py` 화면 스크립트를 그대로 옮긴 것이라, 그쪽을 고치면 `python3 scripts/gen_scripts.py` 로 다시 만든다.
- `extension/parse.js` — 읽은 내용 다듬기(숨고 연동 프로그램 파이썬 규칙을 JS로 옮김).
- `extension/bg.js` — 숨고 창 배치, 브랜드별 로그인 보관·전환(soomgo.com 쿠키를 브랜드마다 이 PC에만 보관), 요청 처리.
- `extension/relay.js` — CRM 화면 ↔ 확장 다리. `window.postMessage({ __cbSoomgo: 'req', id, cmd, args })`.

## CRM 요청 (cmd)
| cmd | args | 하는 일 |
|---|---|---|
| ping | | 버전 |
| status | | 창·로그인·페이지·방 번호·로그인 계정 이름·지금 브랜드 |
| place | { bounds, focus } | 숨고 창(팝업)을 만들거나 옮김 |
| show | | 숨고 창 앞으로 |
| useBrand | { key, name } | 브랜드 바꾸기 — 지금 로그인 보관 → 그 브랜드 보관본으로 바꿔 끼움(없으면 로그인 화면) |
| saveSession | | 상담사가 로그인한 뒤 지금 브랜드로 보관 |
| openRoom | { chatId } | 방 열기 |
| openByNickname | { nickname, customerName, address } | 목록 검색 → 방 열기 |
| backToList | | 채팅 목록으로 |
| extract | { knownSafePhone?, noSafePhone?, noPhoneConsult? } | 정보 갖고오기 (숨고 연동 프로그램 /extract 와 같은 모양) |
| putText | { text } | 입력칸에 넣기만(보내지 않음) |
| sendText | { text, chatId } | 보내기(실제 발송) |

이벤트: `{ __cbSoomgo: 'event', event: { type: 'room', chatId, page } }` — 숨고 창 방이 바뀔 때.
