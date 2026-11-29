# 미소 PoC 일지

0.5.0부터 상담사 PC는 LD플레이어 9만 씁니다. 아래 가상폰 기록은 예전 시험입니다.

## 현재 상태 (0.3.9)

이 PC 가상폰의 미소 앱은 `com.miso` 6.2611.1 이다. 대화 탭 이름은 그대로이고, 목록이 안 뜨면 앱이 「문제가 발생했습니다」를 보여 준다.

## 현재 상태 (0.3.8)

전용 가상폰은 **CbiseoMiso**(안드로이드 14, Play 스토어 포함)입니다. 설치 프로그램이 도구를 받아 가상폰을 자동으로 준비하고, 미소 앱 설치와 로그인은 사용자가 직접 합니다.

아래 환경의 Pixel_7_2·API 37 은 **7월 시험 기록**입니다.

**PC:** PoC PC  
**담당:**  
**기간:** 2026-07-23 ~  

---

## 환경 (7월 시험 기록)

| 항목 | 값 |
|------|-----|
| 에뮬레이터 | Android Emulator (SDK) |
| AVD / 인스턴스명 | `Pixel_7_2` (Play Store) — `avd-config.bat` |
| System image | Google APIs PlayStore, API 37.1 |
| **실행 방법 (확정)** | `run-emulator.bat` — 한국어(ko-KR) 자동 |
| 미소 앱 버전 | **4.2603.4** (versionCode 442) |
| APK 출처 | Play Store |
| 미소 계정 | (PoC 전용, ID만 기록) |
| 패키지 | `com.miso.cleaner` / `MainActivity` |

### 에뮬 실행 (PoC PC)

Studio ▶ Run 대신 아래만 안정적으로 동작함 (2026-07-23 확인):

```powershell
& "$env:LOCALAPPDATA\Android\Sdk\emulator\emulator.exe" -avd Pixel_7_2 -gpu swiftshader_indirect
```

또는 `tools/miso-bridge/run-emulator.bat` 더블클릭.

- `-gpu swiftshader_indirect` — Windows에서 마우스 입력·`adb offline` 회피
- Cold boot: `-no-snapshot-load -no-boot-anim` 추가 가능
- 부팅 후 `adb devices` → **`device`** 확인 (30~90초)

---

## 일별 기록

### 2026-07-23

- **한 일:** 에뮬 부팅·한국어·Play Store → 미소 파트너 설치·로그인. adb UI 덤프로 화면 구조 1차 수집.
- **결과:** … **대화하기** = 숨고 채팅리스트와 동급. adb로 **목록·상세·send** 추출 가능 확인 (`probe_chat_ui.py`).
- **이슈:** … **고용 후 고객 실번호** 건 재테스트 필요. chatId 안정키 미확정. 구앱 종료 배너.
- **다음:** **헤더 박스 탭 → 요청 정보 scrape → ← 복귀** (`probe_extract_request.py`). 고용 후 **고객** 실번호·Phase B 전송.

---

## Phase A/B/C 체크

[../docs/02-poc-checklist.md](../docs/02-poc-checklist.md) 완료율:

- Phase A: / 
- Phase B: / 
- Phase C: / 

---

## PoC 종료 요약 (Go / No-Go)

**판정:**  

**구현 순서 (합의):** 골격 → CRM 연동 → scrape·모션 **하나씩**

1. 에뮬 + 앱 버전:
2. 쉬웠던 것:
3. 어려웠던 것:
4. 브릿지 v0 우선 API:
5. 공식 API 문의 필요:
