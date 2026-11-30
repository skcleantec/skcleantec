# 텔레CRM (TeleCRM)

전화 상담 전용 3열 작업 화면입니다. PC 팝업 창(`?popup=1`)으로 GNB에서 엽니다.

## 활성화

1. **기능 모듈** — 플랫폼/테넌트에서 `mod_telecrm` ON
2. **권한** — 마케터 권한 `crm.view`(화면), `crm.settings`(설정 허브)
3. **접수 저장** — `inquiry.create` 필요

## 화면 구성

| 열 | 역할 |
|---|---|
| 좌 | 접수·고객 (신규/기존, lookup, 이력, 저장) |
| 중 | 상담 스크립트 (읽기 전용, `{고객명}` `{평수}` `{예상가}` 치환) |
| 우 | 가격 안내 — **텔레CRM 단가표** + **발주 전문시공** 탭 |

## 설정

`/admin/crm/settings/scripts` · `…/pricing` · `…/general`(평당·최소·예약금) — 별도 탭에서 CRUD.

발주 전문시공 금액은 **발주서 설정 → 전문시공 옵션**에서 관리하며, 텔레CRM 가격 패널 「발주 전문시공」 탭에서 읽기 전용으로 표시됩니다.

## 숨고 연동 · Chrome 2분할

텔레CRM **「숨고 연동」** ON 시 CRM 팝업(좌·넓게) + 숨고 Chrome(우·최소 ~420px) 2분할. 브릿지 `arrange_soomgo_right_half` + CDP 모바일 viewport — **`window_layout.py`**.

**정상 화면 기준** (상담사·QA·회귀 테스트 공통):

- 채팅 목록·채팅방 입력이 Chrome 프레임 **안**에 보임 (가로 밀림·프레임 밖 없음)
- 하단 검은/회색 여백 없음
- CRM 「숨고 메시지」 **「직접 보내기」** 하단 고정

개발 룰: `.cursor/rules/telecrm-soomgo-chat-ui.mdc` · 사용자 문구: `agent/product/HELP_GUIDE_MARKETER.md` §14 · **정보 갖고오기 장애 정리:** `docs/SOOMGO_BRIDGE_CRM_EXTRACT.md`

## UX

- **설정·발주서** — CRM 헤더 또는 `?panel=settings|issue` 드로어 (솔루션 탭 이동 없이 처리) — 접수 입력은 `localStorage`에 저장됩니다. 창을 닫기 전 미저장 시 브라우저 경고가 뜰 수 있습니다. 저장 성공 시 초안은 삭제됩니다.
- **스크립트** — `Ctrl+1~5` 카테고리, `Ctrl+Shift+←→` 탭, 「스크립트 복사」 버튼
- **가격** — 항목 클릭 시 금액 클립보드 복사
- **기존 고객** — **전화번호·이름** lookup, 동명이인 선택, 접수 **상담 요약**(발주서·메모·안내) — 행 「상세 수정」→ `ScheduleInquiryDetailModal`
- **로그인 복귀** — `CrmPopupEntry` + `LoginPage` sessionStorage 보조로 `/admin/crm?popup=1` 유지

## API

| 경로 | 설명 |
|---|---|
| `/api/crm/*` | 스크립트·가격·lookup 등 |
| `/api/crm/ai/chat-summary` | 숨고 대화 AI 정리 (POST, `mod_telecrm` + 숨고 플랫폼) |
| `/api/crm/ai/usage-month` | 테넌트 이번 달 AI 사용량 (GET — `count`, `limit`, `remaining`, `unlimited`, `enabled`) |
| `/api/crm/customer-lookup?phone=` \| `?name=` | 기존 고객 검색·동명이인 pick·접수 brief |
| `/api/crm/order-options` | 발주 전문시공 옵션(금액 리프) |
| `/api/crm/miso-message-presets` | 미소 저장 문구. 숨고 문구와 따로 저장. 브랜드(`operatingCompanyId`)별. 삭제 시 비밀번호 |
| `/api/crm/miso-message-presets/auto-messages/new_room` | 미소 새 채팅방 자동 메시지 설정 `{ enabled, presetId, updatedAt }` |
| `/api/crm/miso-auto-message-log` | 새 방 자동 메시지 기록. 같은 방 `sent` 는 한 번. 보내기 전 `POST .../claim` |

코드: `server/src/modules/telecrm/`

## Android 동반 앱 (전략)

마케터 **휴대폰(SIM) 통화·SMS** + 동일 CRM API를 쓰는 Android 앱을 전제로, **API·brief·lookup 변경 시 모바일 호환**을 유지한다.

- **전략 문서**: `docs/TELECRM_ANDROID_APP.md`
- **개발 규칙**: `.cursor/rules/telecrm-mobile-app.mdc` (telecrm 경로 수정 시)

## 마케터 가이드

- HTML: `agent/product/marketer-guide.html` (Git 추적)
- Markdown: `agent/product/HELP_GUIDE_MARKETER.md` §14

## 배포·DB

스키마는 Prisma migrate로만 반영합니다. 공유 DB에 `db push` 금지.

## AI 대화 정리 (계획)

- **전체 플랜:** `docs/TELECRM_AI_CHAT_PLAN.md` — 브릿지 로컬 저장 → CRM 「AI 정리」탭 → 서버 요약 API, 로컬 검증 후 배포

## 미구현 (선택)

- **CTI·통화 로그** — 외부 CTI 연동 시 별도 Phase
