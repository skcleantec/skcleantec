# 청소비서 미소 연동 (미소 브릿지)

마케터 PC에서 실행하는 **로컬 브릿지** — [숨고 브릿지](../soomgo-bridge/README.md)와 **별도 제품·별도 포트**로 동작합니다.

| 항목 | 숨고 브릿지 | 미소 브릿지 (예정) |
|------|-------------|-------------------|
| 대상 | 숨고 **웹** (Chrome) | 미소 **Android 앱** (LD플레이어) |
| 로컬 API | `http://127.0.0.1:17890` | `http://127.0.0.1:17891` (초안) |
| 설치명 | 청소비서 숨고 연동 | 청소비서 미소 연동 |
| 설정 폴더 | `%LOCALAPPDATA%\Cbiseo\SoomgoBridge` | `%LOCALAPPDATA%\Cbiseo\MisoBridge` |
| 텔레CRM UI | 숨고 연동 | 미소 연동 (추가 예정) |

## 미소 채널 특성

- **안심번호 없음** — 고객이 고용(매칭)하면 **실전화번호**가 노출됩니다.
- 숨고의 「안심번호 감시」에 대응하는 기능은 **「고용 후 연락처 추출·CRM 반영」** 입니다.
- 견적·예약(고용) **상태**까지 숨고 연동과 **유사한 수준**을 목표로 합니다.
- **LD플레이어 9** 를 폰으로 쓴다. 언어·시간대가 한국어·서울이 아니면 바꾸지 않고 안내만 한다.

## 문서 (순서대로)

| 순서 | 파일 | 내용 |
|------|------|------|
| 1 | [docs/01-roadmap.md](./docs/01-roadmap.md) | 전체 단계·게이트·산출물 |
| 2 | [docs/02-poc-checklist.md](./docs/02-poc-checklist.md) | **사내 PC 1대** PoC 절차 |
| 3 | [docs/03-api-draft.md](./docs/03-api-draft.md) | 로컬 HTTP API 초안 (숨고 브릿지 대응) |
| 4 | [docs/04-data-schema.md](./docs/04-data-schema.md) | extract JSON · 텔레CRM 필드 매핑 |
| 5 | [docs/05-soomgo-parity.md](./docs/05-soomgo-parity.md) | 숨고 ↔ 미소 기능 대응표 |
| 6 | [docs/06-partner-inquiry.md](./docs/06-partner-inquiry.md) | (나중) 미소 공식 API·제휴 문의 초안 |
| — | [docs/07-android-studio-poc-setup.md](./docs/07-android-studio-poc-setup.md) | 예전 PoC 기록. 0.5.0부터 상담사 PC는 LD플레이어만 쓴다 |

## PoC 기록

예전에 쓰던 Android Studio 가상폰 준비 스크립트는 0.5.0에서 뺐습니다. adb(platform-tools)만 남습니다.

- [poc/notes.md](./poc/notes.md) — 일지·이슈·앱 버전
- [poc/screen-map.md](./poc/screen-map.md) — 화면 경로·UI 요소

## LD플레이어로 쓰기

폰은 **LD플레이어 9** 만 씁니다. 기본(태블릿) 창 크기에서는 미소 「대화하기」가 열리지 않고, **모바일 900×1600**(dpi 320)일 때 열립니다.

1. **LD플레이어 9** 를 설치합니다. 연동 프로그램은 `C:\LDPlayer\LDPlayer9`, 설치 목록의 경로, 실행 중인 LD플레이어 순으로 설치 폴더를 찾습니다.
2. LD플레이어 **설정 › 기타 설정 › ADB 디버깅** 을 **「로컬 연결 열기」** 로 바꿉니다. 꺼져 있으면 연동이 휴대폰을 보지 못하고, 상태 안내로 이 설정을 알려 줍니다.
3. 그 안에 **미소 앱을 설치하고 로그인**합니다. 계정은 바꾸지 않습니다.
4. 창 크기를 **모바일 900×1600** 으로 맞춥니다. 꺼져 있을 때 켜면 크기가 다르면 맞춘 뒤 켭니다. **이미 켜져 있는데 크기가 다르면 끄지 않습니다.** 상태에 「LD플레이어 창 크기를 모바일(900×1600)로 바꿔야 합니다. 『크기 맞추고 다시 켜기』를 누르세요.」가 나오고, 그 버튼을 눌렀을 때만 끄고 맞춘 뒤 다시 켭니다 (`POST /phone/fix-resolution`).
5. 언어·시간대가 한국어(ko-KR)·서울이 아니면 자동으로 바꾸지 않고 상태 안내만 합니다.

설정 파일 `%LOCALAPPDATA%\Cbiseo\MisoBridge\config.json`:

```json
{
  "phoneSource": "ldplayer",
  "ldplayer": { "installDir": "C:\\LDPlayer\\LDPlayer9", "index": 0 }
}
```

`phoneSource` 는 항상 `ldplayer` 이고, `phoneName` 은 항상 `LD플레이어` 입니다.

`GET /status` 에 `setupStage`, `install`, `autoSetup`, `phoneSource`, `phoneName`, `resolution`(`900x1600`), `resolutionOk` 가 포함됩니다.

LD플레이어가 없으면 `POST /ldplayer/install` 이 공식 설치 파일을 받아 서명을 확인한 뒤 설치 창을 엽니다. 설치가 끝나면, 또는 `POST /ldplayer/setup` 으로, 꺼져 있을 때만 화면 크기와 ADB 로컬 연결을 맞추고 켭니다. 켜져 있으면 끄지 않습니다.

## 처음 설정 다섯 단계

1. 연동 프로그램 설치
2. LD플레이어 설치 (`POST /ldplayer/install`)
3. 자동 설정 (`POST /ldplayer/setup`)
4. 미소 설치·로그인 (`POST /miso/install`, `POST /miso/open`. 로그인은 사람이 합니다)
5. 텔레CRM에서 「채팅 목록 열기」

## 로컬 실행

1. LD플레이어 9를 켜 둡니다.
2. 미소 앱 설치·로그인
3. 브릿지 기동 — **`run-desktop.bat`**
4. 확인: `http://127.0.0.1:17891/status`

| API | 골격 단계 |
|-----|-----------|
| `GET /status` | **동작** — adb·미소 설치·포그라운드 등 |
| `POST /open-chats` | **동작** |
| `POST /extract` | **동작** |
| `POST /send-message` | **동작** |
| `POST /emulator/start` | 꺼져 있을 때만 LD플레이어를 켠다 |
| `POST /ldplayer/install` | 공식 설치 파일을 받아 설치 창을 연다 |
| `POST /ldplayer/setup` | 꺼져 있을 때 크기·ADB를 맞춘다 |

상세 계약: [docs/03-api-draft.md](./docs/03-api-draft.md)

## 에뮬레이터 마우스가 안 먹을 때

**원인:** 브릿지 **자동화**(목록/추출/전송)는 `uiautomator dump`·adb 입력을 씁니다. 실행 중에는 에뮬 **마우스·터치가 잠시 막히는 것이 정상**입니다.  
텔레CRM **미소 연동 바**가 켜져 있으면 예전에는 4초마다 무거운 `/status` 조회(`dumpsys`)가 겹쳐 더 답답해질 수 있었습니다.

**조치 (v0.2.3+):**

- 폴링은 **`GET /status?lite=1`** (12초 간격) — 에뮬에 거의 손대지 않음
- 자동화 직후 **`uiautomator` 프로세스 정리** — dump 후 마우스 복구
- 연동 바에 **「자동화 실행 중」** 안내 표시

**수동으로 에뮬 조작할 때:** 목록 열기·정보 가져오기·메시지 전송이 **끝난 뒤** 마우스를 쓰세요.  
그래도 안 되면 브릿지·텔레CRM 탭을 잠시 닫았다가 다시 여세요. LD플레이어는 끄지 않아도 됩니다.

## 현재 상태

| 단계 | 상태 |
|------|------|
| 가이드·초안 | 작성됨 (`docs/`) |
| 사내 PoC | 채팅 목록·상세 추출 경로 확인됨 |
| 연동 프로그램 | **v0.5.0** — 폰은 LD플레이어 9만 쓴다. 없으면 공식 설치 파일을 받아 서명을 확인한 뒤 설치 창을 연다. 꺼져 있으면 900×1600·ADB 로컬 연결을 맞춘 뒤 켠다. 채팅방 안에 있으면 입력칸이 비어 있을 때만 뒤로 나와 대화 목록을 읽는다 |
| 채팅방 구분 | 고객명 + 서비스 요약(지역·유형·일정)으로 고정. 마지막 메시지·시각·안읽음은 구분값에 넣지 않음. 같은 이름으로 구분이 안 되면 오류. 다른 방으로 대체하지 않음 |
| 텔레CRM | 미소 연동 바가 LD플레이어 설치·자동 설정·미소 설치·로그인·준비 단계를 안내 |
| 채팅방 안전 | 고른 방이 아니면 열거나 보내지 않음. 구분값은 고객명과 서비스 요약만 사용 |
| 설치 프로그램·매니페스트 | **v0.5.0** — `MisoBridge-Setup-0.5.0.exe`. 데이터 폴더 `%LOCALAPPDATA%\Cbiseo\MisoBridge`. adb만 따로 받고, LD플레이어·미소 앱은 설치 파일에 넣지 않는다 |

## 참고 (저장소 내)

- 숨고 브릿지 구현: `tools/soomgo-bridge/`
- 텔레CRM API: `docs/TELECRM.md`, `docs/TELECRM_ANDROID_APP.md`
- 숨고 릴리스 규칙: `.cursor/rules/soomgo-bridge-auto-update.mdc`, `telecrm-android-release.mdc` (미소는 추후 동일 패턴 검토)
