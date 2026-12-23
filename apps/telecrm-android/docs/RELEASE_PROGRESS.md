# 청소비서(마케터) Android — 버전별 진행 기록

> **패키지:** `com.cbiseo.marketer` · **표시명:** `청소비서(마케터)`  
> **Play 가이드:** [`GOOGLE_PLAY_TELECRM.md`](./GOOGLE_PLAY_TELECRM.md)  
> **Play 개발자 계정:** Morgan Pyo · 계정 ID `7331486328299394690` — [`docs/GOOGLE_PLAY_CONSOLE.md`](../../../docs/GOOGLE_PLAY_CONSOLE.md)  
> **Gradle 버전 소스:** `app/build.gradle.kts`

---

## 현재 상태 (최종 갱신: 2026-12-23)

| 항목 | 값 |
|------|-----|
| **최신 versionCode** | 81 |
| **최신 versionName** | `0.9.41-internal` |
| **targetSdk** | **36** |
| **Play 공개 테스트** | v30 AAB · API 36 |
| **Play 내부 테스트** | **v81 AAB** 로컬 빌드 · Play Console 업로드는 표마왕이 직접 |
| **Play 비공개 테스트** | v35 기준 · v38 승격은 별도 |
| **Play 프로덕션** | 검토 완료 · 출시 (2026-09-03) · 스토어 최신은 v35 · **v81 AAB는 로컬 빌드만** |
| **sideload (`/telecrm-app`)** | v81 · `0.9.41-internal` · Railway LATEST 81 · **MIN 35** (Play 프로덕션 번호. 그 위로 올리면 스토어에 없는 필수 업데이트 팝업이 반복됨) |
| **release 최적화** | `isMinifyEnabled` + `isShrinkResources` + R8 fullMode |

---

## 에이전트·개발자 — 기록 의무

`versionCode` / `versionName` 변경, AAB·APK 빌드, Play 트랙 업로드, Railway `TELECRM_APP_*` 갱신, 출시 관련 기능 완료 시 **본 파일 최상단 표·버전 로그에 반드시 한 줄(또는 섹션) 추가**한다.

- **규칙:** `.cursor/rules/telecrm-android-release.mdc`
- **새 항목은 표 맨 위(최신 first)** 에 추가
- Play에 올린 트랙·AAB 파일명·git 커밋·미완료 TODO를 함께 적는다

### 새 버전 항목 템플릿

```markdown
### v{versionCode} · `{versionName}` — YYYY-MM-DD

| 항목 | 내용 |
|------|------|
| **Play 트랙** | 내부 / 비공개 / 공개 / 프로덕션 / — |
| **AAB** | `dist/telecrm-play-{versionName}-{versionCode}.aab` |
| **SHA256** | (빌드 출력) |
| **Git** | `abcdef12` — 커밋 제목 |
| **변경 요약** | 한 줄 |
| **서버/CRM** | 해당 시 API·WS 변경 |
| **검증** | 실기기·PC CRM 체크리스트 |
| **메모** | Play 거절·이슈·다음 할 일 |
```

---

## 버전 로그 (최신 → 과거)

### v81 · `0.9.41-internal` — 2026-12-23

| 항목 | 내용 |
|------|------|
| **Play 트랙** | 내부 테스트 · 표마왕이 직접 업로드 예정 |
| **AAB** | `dist/telecrm-play-0.9.41-internal-81.aab` |
| **SHA256** | `be769f22e10f2a6bf41a559ca45ebda7cd9d7236714b7cbdf441869b8e904cd3` |
| **mapping** | `dist/telecrm-play-0.9.41-internal-81-mapping.txt` |
| **sideload APK** | `dist/telecrm-release-0.9.41-internal.apk` · SHA256 `fa67ad72ece7c08e603bab974657080f223d591c7b4e3591ce4bd4646943c9af` |
| **Git** | staging — 앱 아이콘 레터링 v5로 교체 (청소비서·마케터) + 스토어 512 아이콘 |
| **변경 요약** | 앱 아이콘을 레터링 v5로 교체 |
| **서버/CRM** | fallback 81 / `0.9.41-internal` · Railway LATEST 81 · **MIN 35** · Release `telecrm-v0.9.41-internal` |
| **검증** | `bundlePlayRelease`·`assembleSideloadRelease` 성공 · versionCode 81 · R8 minify 유지 · AAB 안 아이콘이 새 레터링 |
| **메모** | 78·80은 이미 사용됨. 스토어 512는 이미 검토 중이라 다시 올리지 않음. Play 업로드는 표마왕 |

### v80 · `0.9.40-internal` — 2026-12-20

| 항목 | 내용 |
|------|------|
| **Play 트랙** | 내부 테스트 · 표마왕이 직접 업로드 예정 |
| **AAB** | `dist/telecrm-play-0.9.40-internal-80.aab` |
| **SHA256** | `449146358541c57fa877d93b5ddfffa3ecb4e639ed20f563bd69e03dfe664379` |
| **mapping** | `dist/telecrm-play-0.9.40-internal-80-mapping.txt` |
| **sideload APK** | `dist/telecrm-release-0.9.40-internal.apk` · SHA256 `745cc138c123fb4f6ccfd7bea7d5eefe5d90ef6dbd2080f3293237086e9bbfd8` |
| **Git** | 미소 연동: 채팅 목록에 서비스 희망일 딱지(오토봇 딱지 date 연동) + 확장 0.8.24 |
| **변경 요약** | 미소 채팅 목록에 서비스 희망일 딱지를 붙이고, 방을 열면 희망일을 올린다. 좁은 창에서 목록이 옆으로 밀리던 것을 맞춤 |
| **서버/CRM** | 딱지 전달에 희망일(YYYY-MM-DD)을 허용. fallback 80 / `0.9.40-internal` · Railway LATEST 80 · **MIN 35** |
| **검증** | `bundlePlayRelease`·`assembleSideloadRelease` 성공 · versionCode 80 · R8 minify 유지 · 화면 잠금·Display API 재도입 없음 |
| **메모** | 화면 잠금·Display API 재도입 없음. Play 업로드는 표마왕. MIN은 35 유지 |

### v78 · `0.9.38-internal` — 2026-12-18

| 항목 | 내용 |
|------|------|
| **Play 트랙** | 내부 테스트 · 표마왕이 직접 업로드 예정 |
| **AAB** | `dist/telecrm-play-0.9.38-internal-78.aab` |
| **SHA256** | `c1dc416969843cd86a6bd250fb5e36c07a8883e225d8d595606a6edbce581af1` |
| **mapping** | `dist/telecrm-play-0.9.38-internal-78-mapping.txt` |
| **sideload APK** | `dist/telecrm-release-0.9.38-internal.apk` · SHA256 `d56423540e27c00dc3b9632ee097e4c963b3f986e582ee2ee214ec14123b58ac` |
| **Git** | 마케터 앱 0.9.38: 미소 채팅 아래 빈칸 제거, 숨고 견적읽음 딱지 끔·모양 수정 |
| **변경 요약** | 미소 채팅 아래 흰 빈칸을 없앰. 숨고 목록 「견적 읽음」 딱지는 서버가 빈 목록을 주어 안 그림. 다시 켤 때 깨지지 않게 딱지 모양을 고침 |
| **서버/CRM** | 견적 읽음 목록은 `TELECRM_SOOMGO_READS_BADGE=on` 일 때만 반환. fallback 78 / `0.9.38-internal` · Railway LATEST 78 · **MIN 35** |
| **검증** | `bundlePlayRelease`·`assembleSideloadRelease` 성공 · versionCode 78 · R8 minify 유지 · 화면 잠금·Display API 재도입 없음 |
| **메모** | 화면 잠금·Display API 재도입 없음. Play 업로드는 표마왕. MIN은 35 유지 |

### v77 · `0.9.37-internal` — 2026-12-18

| 항목 | 내용 |
|------|------|
| **Play 트랙** | 내부 테스트 · 표마왕이 직접 업로드 예정 |
| **AAB** | `dist/telecrm-play-0.9.37-internal-77.aab` |
| **SHA256** | `d50e199736a672367992d55751268da0a5ac25aaf3d8159a18c48892e4e7c835` |
| **mapping** | `dist/telecrm-play-0.9.37-internal-77-mapping.txt` |
| **sideload APK** | `dist/telecrm-release-0.9.37-internal.apk` · SHA256 `5fbe3d6a9fbeb76223a1b213b076b938cb6d22c83fd922320467f2e809079062` |
| **Git** | staging — 마케터 앱 0.9.37: 미소 채팅 화면 폰 폭에 맞게 자동 조정(오른쪽 잘림 수정) |
| **변경 요약** | 미소 채팅이 휴대폰 너비에 맞게 보이고 오른쪽이 잘리지 않음 |
| **서버/CRM** | fallback 77 / `0.9.37-internal` · Railway LATEST 77 · **MIN 35** · Release `telecrm-v0.9.37-internal` |
| **검증** | AAB 매니페스트 versionCode 77 · `FOREGROUND_SERVICE_REMOTE_MESSAGING` 있음 · `FOREGROUND_SERVICE_DATA_SYNC` 없음 · R8 minify 유지 |
| **메모** | 화면 잠금·Display API 재도입 없음. Play 업로드는 표마왕 |

### v76 · `0.9.36-internal` — 2026-12-16

| 항목 | 내용 |
|------|------|
| **Play 트랙** | 내부 테스트 · 표마왕이 직접 업로드 예정 |
| **AAB** | `dist/telecrm-play-0.9.36-internal-76.aab` |
| **SHA256** | `859b53af27a782c1f895b89605717aca1510b82b56df7dd91733f431e7cd64da` |
| **mapping** | `dist/telecrm-play-0.9.36-internal-76-mapping.txt` |
| **Git** | staging — 마케터 앱 0.9.36(76): Play 업로드용 AAB (0.9.35와 같은 코드) |
| **변경 요약** | 0.9.35와 동일 코드, Play 번들 번호만 올림 |
| **서버/CRM** | 설치용 APK·GitHub Release·Railway `TELECRM_APP_*` 변경 없음. 설치 페이지는 0.9.35(75) |
| **검증** | AAB 매니페스트에 `FOREGROUND_SERVICE_REMOTE_MESSAGING` 있음 · `FOREGROUND_SERVICE_DATA_SYNC` 없음 · R8 minify 유지 |
| **메모** | Play 0.9.35(75)는 번들 추가가 없어 거절됨. 75번은 재사용 불가 |

### v75 · `0.9.35-internal` — 2026-12-16

잠금화면 PC 통화 수신 안정화(원격 메시지 서비스·배터리 설정 경고·타임아웃 복구) + 견적·내 문구 문자로 보내기 보강. sideload APK SHA256 `177dcbd0a46b77972e951d8536c6e5d9d3db9b40339ee79977a97252126b98c0` · Play 테스트용 AAB `dist/telecrm-play-0.9.35-internal-75.aab` SHA256 `9e555934fe909d470cfc5046d2e58c033120f445001dbe4c6f7180e2a1f2c081` · mapping `dist/telecrm-play-0.9.35-internal-75-mapping.txt` · Play Console 업로드는 별도 · Release `telecrm-v0.9.35-internal` · Railway `TELECRM_APP_*` staging+production.

### v57 · `0.9.17-internal` — 2026-12-04

| 항목 | 내용 |
|------|------|
| **Play 트랙** | AAB만 빌드 · Play Console 업로드는 아직 안 함 |
| **AAB** | `apps/telecrm-android/dist/telecrm-play-0.9.17-internal-57.aab` (3,615,943 bytes) |
| **AAB SHA256** | `c82415636d33cea72655cb0555132c87d38889f52d0f1497a6da0488a9ba8ba0` |
| **mapping** | `apps/telecrm-android/dist/telecrm-play-0.9.17-internal-57-mapping.txt` |
| **Git** | `3b7f868c` — 마케터 앱 0.9.17: 발신 자동 고객 조회가 무한 반복되던 문제 |
| **변경 요약** | 발신 화면에서 고객 조회가 끝나지 않고 반복되던 문제를 고침. 0.9.13~0.9.16 번들은 쓰지 않음 |
| **서버/CRM** | 이번 빌드에서 Railway `TELECRM_APP_*` 변경 없음 |
| **검증** | `bundlePlayRelease` 성공 · AAB에 `base/assets/miso/` 5개 파일 포함 |
| **Play 권장 조치** | R8 minify·리소스 축소 유지 · 화면 잠금·Display API 재도입 없음 · Play 대시보드는 업로드 전이라 재확인 안 함 |
| **메모** | 설치 페이지·sideload 매니페스트는 그대로 · Play 업로드는 사용자가 직접 · 0.9.13~0.9.16 AAB는 올리지 않음 |

### v56 · `0.9.16-internal` — 2026-12-04

| 항목 | 내용 |
|------|------|
| **Play 트랙** | AAB만 빌드 · Play Console 업로드는 아직 안 함 |
| **AAB** | `apps/telecrm-android/dist/telecrm-play-0.9.16-internal-56.aab` (3,615,358 bytes) |
| **AAB SHA256** | `e7b33d2ab38c979f3bad3604ef60acbeae651ff5d279c9c29d25bda700eefee5` |
| **mapping** | `apps/telecrm-android/dist/telecrm-play-0.9.16-internal-56-mapping.txt` |
| **Git** | `9c02ce42` — 마케터 앱 0.9.16: 미소 채팅방 아래 내 문구 줄, 문구 관리에서 사진 넣기 |
| **변경 요약** | 미소 화면 맨 아래 내 문구를 누르면 메시지 칸에 들어감. 앱 안 문구 관리에서 사진첩으로 사진을 넣음. 0.9.13~0.9.15 번들은 쓰지 않음 |
| **서버/CRM** | 이번 빌드에서 Railway `TELECRM_APP_*` 변경 없음 |
| **검증** | `bundlePlayRelease` 성공 · AAB에 `base/assets/miso/` 5개 파일 포함 |
| **Play 권장 조치** | R8 minify·리소스 축소 유지 · 화면 잠금·Display API 재도입 없음 · Play 대시보드는 업로드 전이라 재확인 안 함 |
| **메모** | 설치 페이지·sideload 매니페스트는 그대로 · Play 업로드는 사용자가 직접 · 0.9.13~0.9.15 AAB는 올리지 않음 |

### v55 · `0.9.15-internal` — 2026-12-04

| 항목 | 내용 |
|------|------|
| **Play 트랙** | AAB만 빌드 · Play Console 업로드는 아직 안 함 |
| **AAB** | `apps/telecrm-android/dist/telecrm-play-0.9.15-internal-55.aab` (3,608,180 bytes) |
| **AAB SHA256** | `cedf0b37237358849c4216613896c82cffa6f6ac8d2774205d98083e2008bc7e` |
| **mapping** | `apps/telecrm-android/dist/telecrm-play-0.9.15-internal-55-mapping.txt` |
| **Git** | `587296a2` — 마케터 앱 0.9.15: 부재+1, 모바일 발주서 발급, 미소 채팅방 바로가기, 발신 자동 조회, 견적 화면 |
| **변경 요약** | 부재+1, 앱 안에서 모바일 발주서 발급, 미소 채팅방 바로가기, 발신 자동 고객 조회·맨 위 검색, 견적 화면 높이. 0.9.13·0.9.14 번들은 쓰지 않음 |
| **서버/CRM** | 이번 빌드에서 Railway `TELECRM_APP_*` 변경 없음 |
| **검증** | `bundlePlayRelease` 성공 · AAB에 `base/assets/miso/` 5개 파일 포함 |
| **Play 권장 조치** | R8 minify·리소스 축소 유지 · 화면 잠금·Display API 재도입 없음 · Play 대시보드는 업로드 전이라 재확인 안 함 |
| **메모** | 설치 페이지·sideload 매니페스트는 그대로 · Play 업로드는 사용자가 직접 · 0.9.13·0.9.14 AAB는 올리지 않음 |

### v54 · `0.9.14-internal` — 2026-12-04

| 항목 | 내용 |
|------|------|
| **Play 트랙** | AAB만 빌드 · Play Console 업로드는 아직 안 함 |
| **AAB** | `apps/telecrm-android/dist/telecrm-play-0.9.14-internal-54.aab` (3,600,406 bytes) |
| **AAB SHA256** | `96c31584d5a715881d1a8cdb410811aff8249ddcd94c88e4da8bb05b1a5b3a95` |
| **mapping** | `apps/telecrm-android/dist/telecrm-play-0.9.14-internal-54-mapping.txt` |
| **Git** | `86f7f467` — 마케터 앱 0.9.14: 업무 탭에 PC CRM 숫자·부재보류, 견적·문구 창 키보드 |
| **변경 요약** | 업무 탭에 PC와 같은 숫자·부재보류 목록·바로 통화·상태 변경. 견적·문구 창은 키보드가 올라오면 창 전체가 밀림. 0.9.13 번들은 쓰지 않음 |
| **서버/CRM** | 이번 빌드에서 Railway `TELECRM_APP_*` 변경 없음 |
| **검증** | `bundlePlayRelease` 성공 · AAB에 `base/assets/miso/` 5개 파일 포함 |
| **Play 권장 조치** | R8 minify·리소스 축소 유지 · 화면 잠금·Display API 재도입 없음 · Play 대시보드는 업로드 전이라 재확인 안 함 |
| **메모** | 설치 페이지·sideload 매니페스트는 그대로 · Play 업로드는 사용자가 직접 · 0.9.13 AAB는 올리지 않음 |

### v53 · `0.9.13-internal` — 2026-12-04

| 항목 | 내용 |
|------|------|
| **Play 트랙** | AAB만 빌드 · Play Console 업로드는 아직 안 함 |
| **AAB** | `apps/telecrm-android/dist/telecrm-play-0.9.13-internal-53.aab` (3,601,342 bytes) |
| **AAB SHA256** | `79c06c114ce7f12057106bcee1b2cd12a98abda3a467fa031d13d2bb09b01f45` |
| **mapping** | `apps/telecrm-android/dist/telecrm-play-0.9.13-internal-53-mapping.txt` |
| **Git** | `8f62102a` — 마케터 앱 0.9.13: 메시지는 내 대화만, 시스템 바 겹침, 새로고침, 다이얼 진동, 내 문구 번호, 견적 화면 |
| **변경 요약** | 메시지 내 대화만, 시스템 바 겹침 정리, 새로고침, 다이얼 진동·즉시 입력·화면 맞춤, 내 문구 번호 줄, 견적 화면을 견적·문구 창 안에. VIBRATE 일반 권한 추가 |
| **서버/CRM** | 이번 빌드에서 Railway `TELECRM_APP_*` 변경 없음 |
| **검증** | `bundlePlayRelease` 성공 · AAB에 `base/assets/miso/` 5개 파일 포함 |
| **Play 권장 조치** | R8 minify·리소스 축소 유지 · 화면 잠금·Display API 재도입 없음 · Play 대시보드는 업로드 전이라 재확인 안 함 |
| **메모** | 설치 페이지·sideload 매니페스트는 그대로 · Play 업로드는 사용자가 직접 |

### v52 · `0.9.12-internal` — 2026-12-04

| 항목 | 내용 |
|------|------|
| **Play 트랙** | AAB만 빌드 · Play Console 업로드는 아직 안 함 |
| **AAB** | `apps/telecrm-android/dist/telecrm-play-0.9.12-internal-52.aab` (3,591,110 bytes) |
| **AAB SHA256** | `1b04cf6d465041c3176a25fe595889d8d7a7146c04b8e1442ede1dea42c9cdfc` |
| **mapping** | `apps/telecrm-android/dist/telecrm-play-0.9.12-internal-52-mapping.txt` |
| **Git** | `8ac6bca5` — 마케터 앱 0.9.12: 통화·접수 상세 새 화면, 링크 문자·견적·내 문구 창, 통화 메모, 메인 정리 |
| **변경 요약** | 통화·접수 상세, 링크 문자·견적·내 문구, 통화 메모, 메인 머리·수신·업무 정리 |
| **서버/CRM** | 이번 빌드에서 Railway `TELECRM_APP_*` 변경 없음 |
| **검증** | `bundlePlayRelease` 성공 · AAB에 `base/assets/miso/` 5개 파일 포함 |
| **Play 권장 조치** | R8 minify·리소스 축소 유지 · 화면 잠금·Display API 재도입 없음 · Play 대시보드는 업로드 전이라 재확인 안 함 |
| **메모** | 설치 페이지·sideload 매니페스트는 그대로 · Play 업로드는 사용자가 직접 |

### v41 · `0.9.1-internal` — 2026-11-20

| 항목 | 내용 |
|------|------|
| **Play 트랙** | AAB만 빌드 · Play Console 업로드는 아직 안 함 (v40이 전화 기능 필수 선언으로 검토에서 막힘) |
| **AAB** | `apps/telecrm-android/dist/telecrm-play-0.9.1-internal-41.aab` |
| **AAB SHA256** | `c14348f967ebe40fddd9df950cd0aae1ec2b5f9f9387e75c263296db5e8d5e9e` |
| **mapping** | `apps/telecrm-android/dist/telecrm-play-0.9.1-internal-41-mapping.txt` |
| **sideload APK** | `apps/telecrm-android/dist/telecrm-release-0.9.1-internal.apk` |
| **APK SHA256** | `d068c84b803723176702fce4edc59927a1b66c0535ac436fb490a11a68be1529` |
| **Git** | `21bd01db` — 전화 없는 기기 확인을 걸기·다이얼 두 곳에 맞게 넣는다 |
| **변경 요약** | 전화 기능이 없는 기기에도 설치 · 연결 표시·로그인 글자·다이얼 고객 이름은 v40과 같음 |
| **서버/CRM** | 서버 소스는 그대로 · Railway staging·production LATEST=MIN=41 |
| **검증** | `bundlePlayRelease` · `assembleSideloadRelease` · aapt2 badging `uses-feature-not-required: android.hardware.telephony` |
| **Play 권장 조치** | R8 minify·리소스 축소 유지 · 화면 잠금·Display API 재도입 없음 |
| **메모** | Release `telecrm-v0.9.1-internal` · 설치 페이지 `/telecrm-app` · Play 업로드는 별도 |

### v40 · `0.9.0-internal` — 2026-11-20

| 항목 | 내용 |
|------|------|
| **Play 트랙** | AAB만 빌드 · Play Console 업로드는 아직 안 함 |
| **AAB** | `apps/telecrm-android/dist/telecrm-play-0.9.0-internal-40.aab` |
| **AAB SHA256** | `78b5c423914e57eb4ab45a26c48a8ae00b1631fe71320c0455b435e840ab2a8b` |
| **mapping** | `apps/telecrm-android/dist/telecrm-play-0.9.0-internal-40-mapping.txt` |
| **sideload APK** | `apps/telecrm-android/dist/telecrm-release-0.9.0-internal.apk` |
| **APK SHA256** | `b4310a0cc2ec505d3cd88c6b47bf41eff5365ee9156fb0c9aad910b7515a665e` |
| **Git** | `e2424348` 기능 위에 versionCode 40 |
| **변경 요약** | 연결 표시가 실제와 맞음 · 로그인 글자가 보임 · 다이얼 번호 위에 고객 이름 |
| **서버/CRM** | 서버 소스는 그대로 · Railway staging·production LATEST=MIN=40 |
| **검증** | `assembleSideloadRelease` · `bundlePlayRelease` |
| **메모** | Release `telecrm-v0.9.0-internal` · Play 업로드는 별도 · 다크 모드 로그인 글자는 기기에서 확인 |

### v39 · `0.8.9-internal` — 2026-11-03

| 항목 | 내용 |
|------|------|
| **Play 트랙** | AAB만 빌드 · Play Console 업로드는 아직 안 함 |
| **AAB** | `apps/telecrm-android/dist/telecrm-play-0.8.9-internal-39.aab` |
| **SHA256** | `8ec3f588ccdced1a4941beb19206afdf69f2dad44fdedcef2b939bfd2d214b93` |
| **mapping** | `apps/telecrm-android/dist/telecrm-play-0.8.9-internal-39-mapping.txt` |
| **Git** | 발신 통화가 수신 벨로 PC 접수란을 지우지 않게 |
| **변경 요약** | 앱이 직접 건 전화는 수신 화면·PC 알림으로 올리지 않음 |
| **서버/CRM** | 최근 발신이면 수신 알림 생략 · PC는 같은 번호면 접수란 유지 |
| **검증** | `bundlePlayRelease` |
| **메모** | Play 업로드·sideload Railway 변수는 이번 빌드에서 하지 않음 |

### v38 · `0.8.8-internal` — 2026-11-01

| 항목 | 내용 |
|------|------|
| **Play 트랙** | AAB만 빌드 · Play Console 업로드는 아직 안 함 |
| **AAB** | `apps/telecrm-android/dist/telecrm-play-0.8.8-internal-38.aab` |
| **AAB SHA256** | `25d0ddcc6a74ef0c6232822daff537a844043acacbb7999e9a103fda42880138` |
| **mapping** | `apps/telecrm-android/dist/telecrm-play-0.8.8-internal-38-mapping.txt` |
| **sideload APK** | `apps/telecrm-android/dist/telecrm-release-0.8.8-internal.apk` |
| **APK SHA256** | `08fc301b6fcefe479375c02f60ec204afa201ce8cfafb3ac2017266138c5c9de` |
| **Git** | `874771b4` — 마케터 앱: 상단 필수 설정 단추 — 꺼진 설정을 앱 안에서 바로 켜기 |
| **변경 요약** | 상단 필수 설정 단추 · 전화 화면 위 고객 이름·접수 정보 카드 |
| **서버/CRM** | 매니페스트 fallback 38 · 운영 Railway LATEST 38 · MIN 35 유지 |
| **검증** | `bundlePlayRelease` · `assembleSideloadRelease` |
| **메모** | Release `telecrm-v0.8.8-internal` · 필수 업데이트(MIN)는 올리지 않음 |

### v35 · `0.8.5-internal` — 2026-09-16

| 항목 | 내용 |
|------|------|
| **Play 트랙** | **내부 테스트** — v34 권장 경고(크기·매핑 없음) 대응 |
| **AAB** | `apps/telecrm-android/dist/telecrm-play-0.8.5-internal-35.aab` |
| **AAB SHA256** | `627b942e531ca013df5ddfcd7fa3f7d57536a447795fb706738036cc816a8ae8` |
| **mapping** | `apps/telecrm-android/dist/telecrm-play-0.8.5-internal-35-mapping.txt` — Play 「난독화 해제 파일」에 함께 업로드 |
| **sideload APK** | `apps/telecrm-android/dist/telecrm-release-0.8.5-internal.apk` |
| **APK SHA256** | `7a522572993ee75482c580a353152d52c2efb7189ee39e6a6e165f93c2e63f88` |
| **Git** | release minify+R8 fullMode · Play v34 경고 해소 |
| **변경 요약** | 앱 용량 줄임 · 크래시 분석용 매핑 파일 포함 |
| **서버/CRM** | 매니페스트 fallback 35 |
| **검증** | `bundlePlayRelease` · `assembleSideloadRelease` |
| **Play 권장 조치** | v34 「다운로드 APK보다 큼」·「매핑 파일 없음」→ R8 minify/shrink 켜고 mapping 업로드 |
| **메모** | v34는 난독화 없이 올라가서 경고. 35로 대체 업로드 |

### v34 · `0.8.4-internal` — 2026-09-16

| 항목 | 내용 |
|------|------|
| **Play 트랙** | **내부 테스트** 업로드용 AAB (33은 Play에 이미 사용됨) |
| **AAB** | `apps/telecrm-android/dist/telecrm-play-0.8.4-internal-34.aab` |
| **AAB SHA256** | `9a2c3fb81e6653197a87ef666a6ea959b5a44f231fa0d4038ce1e06d0cc06206` |
| **sideload APK** | `apps/telecrm-android/dist/telecrm-release-0.8.4-internal.apk` |
| **APK SHA256** | `a05a2610b9ca1af078698b9115ad4d99e30d0851351beeca08ec9e48ccee6835` |
| **Git** | Play 33 충돌로 versionCode 34 재빌드 · 통화 종료 후 수신 화면 닫힘 유지 |
| **변경 요약** | 통화가 끝나면 수신·고객조회 화면을 닫음 (Play용 34) |
| **서버/CRM** | 매니페스트 fallback 34 |
| **검증** | `bundlePlayRelease` · `assembleSideloadRelease` |
| **메모** | Release `telecrm-v0.8.4-internal` · Railway staging+production 변수 설정 |

### v33 · `0.8.3-internal` — 2026-09-16

| 항목 | 내용 |
|------|------|
| **Play 트랙** | **내부 테스트** 업로드용 AAB |
| **AAB** | `apps/telecrm-android/dist/telecrm-play-0.8.3-internal-33.aab` |
| **AAB SHA256** | `2bc79c81b35572bfeba95babb77e521ff869db327f2e4207c6763c492f73b112` |
| **sideload APK** | `apps/telecrm-android/dist/telecrm-release-0.8.3-internal.apk` |
| **APK SHA256** | `87bb4d12e24cd8e871cede3c6fb9ef8686cf605794c324990f6c4beeeacdd7ea` |
| **Git** | 통화 종료 후 「고객조회중」 수신 화면 잔류 수정 + versionCode 33 |
| **변경 요약** | 통화가 끝나면 수신·고객조회 화면을 닫음 |
| **서버/CRM** | 매니페스트 fallback 33 |
| **검증** | `bundlePlayRelease` · `assembleSideloadRelease` |
| **Play 권장 조치** | v32와 동일(넓은 화면·R8 minify 끔 유지). minify를 새로 끄지 않음 |
| **메모** | Release `telecrm-v0.8.3-internal` · Railway staging+production 변수 설정 |

### v32 · `0.8.2-internal` — 2026-09-03

| 항목 | 내용 |
|------|------|
| **Play 트랙** | **내부 테스트** 업로드용 AAB |
| **AAB** | `dist/telecrm-play-0.8.2-internal-32.aab` |
| **AAB SHA256** | `f60ff3e21d36d54c04487862d7284c20316e13151adadb42c14a2cabc858d893` |
| **sideload APK** | `dist/telecrm-release-0.8.2-internal.apk` |
| **APK SHA256** | `2865559bf8ad10c32951eeadd421105443a6b466eee0fe2564db41c70a168056` |
| **Git** | `c5b62278` — 마케터 앱 필수설정·수신 CRM·관리자 메시지 |
| **변경 요약** | 필수 설정 잠금 · 수신 이름/상태 · 관리자↔마케터 메시지 · 부재 알림 |
| **서버/CRM** | batch lookup · call-sessions phone · ADMIN↔MARKETER · 공지 마케터 |
| **검증** | `verify-admin-marketer-messages` · server/client tsc · AAB/APK 빌드 |
| **메모** | Release `telecrm-v0.8.2-internal` · Railway staging+production 변수 설정 |

### v30 · `0.8.0-internal` — 2026-09-01

| 항목 | 내용 |
|------|------|
| **Play 트랙** | **공개 테스트** 업로드용 · Target API 36 정책 대응 |
| **AAB** | `dist/telecrm-play-0.8.0-internal-30.aab` |
| **SHA256** | `b154ffb51bcf8b10a2104283b3570e1da9af22db56561da728b1480257df5f16` |
| **Git** | — |
| **변경 요약** | `compileSdk`/`targetSdk` 36 유지 · versionCode +1 · Play API 36 정책 재제출용 |
| **검증** | bundletool manifest `targetSdkVersion=36` 확인 |
| **메모** | v19(API 35) 트랙 제거 후 v30만 출시 · 데이터 보안 연락처 선언 동시 제출 |

---

### v29 · `0.7.9-internal` — 2026-08-28

| 항목 | 내용 |
|------|------|
| **Play 트랙** | **공개 테스트** — v19(`REQUEST_INSTALL_PACKAGES`) 대체 |
| **AAB** | `dist/telecrm-play-0.7.9-internal-29.aab` |
| **SHA256** | `95ffe55b5bb0e801676824cddadcc5a0de17ccdbe5d9205fedadc33a9761e489` |
| **Git** | — |
| **변경 요약** | targetSdk 36 유지 · `REQUEST_INSTALL_PACKAGES` sideload 전용 manifest · v19 정책 위반 대체 |
| **검증** | play merged manifest 권한 없음 · AAB 빌드 |
| **메모** | 공개 테스트 트랙에서 v19 제거 후 v29만 출시 |

---

### v28 · `0.7.8-internal` — 2026-08-28

| 항목 | 내용 |
|------|------|
| **Play 트랙** | **비공개 테스트** 업로드용 · targetSdk 36 (Android 16) |
| **AAB** | `dist/telecrm-play-0.7.8-internal-28.aab` |
| **SHA256** | `d0160a2309149fc2a46780b5ab055e00356394f6ed9e98d9d1fceec1c08ce52e` |
| **Git** | — |
| **변경 요약** | `compileSdk`/`targetSdk` 35→36 · Play API 정책(2026-08-31) 대응 · 기능 변경 없음 |
| **검증** | AAB 빌드 성공 · Play Console target API 경고 해소 목표 |
| **메모** | sideload Railway `TELECRM_APP_*`는 v27 유지 (Play 전용 bump) |

---

### v27 · `0.7.7-internal` — 2026-08-20

| 항목 | 내용 |
|------|------|
| **Play 트랙** | **비공개 테스트** 업로드용 · `REQUEST_INSTALL_PACKAGES` 제거 |
| **AAB** | `dist/telecrm-play-0.7.7-internal-27.aab` |
| **SHA256** | `20f61a7b6a36e2b20331f5bcb8fda964582896218f5aaad89607ba4c4a3c6506` |
| **Git** | `aa57a695` — feat(telecrm-android): Play flavor v27 — REQUEST_INSTALL_PACKAGES 제거 |
| **변경 요약** | `play`/`sideload` flavor · Play AAB sideload 업데이트·설치 권한 제거 · UI 숨김 |
| **검증** | merged manifest에 `REQUEST_INSTALL_PACKAGES` 없음 확인 |
| **메모** | Play Console 「패키지 설치 요청」 양식 해소 목표 |

---

### v26 · `0.7.6-internal` — 2026-08-20

| 항목 | 내용 |
|------|------|
| **Play 트랙** | **비공개 테스트** 업로드용 (내부 v25와 versionCode 중복 방지) |
| **AAB** | `dist/telecrm-play-0.7.6-internal-26.aab` |
| **SHA256** | `f13f1e79a3d81d426a43e661a2fd0c67645c546979cda78320b824ce90e2f82d` |
| **Git** | `cd8de1ff` — docs(telecrm-android): RELEASE_PROGRESS 버전 기록 및 v26 bump |
| **변경 요약** | versionCode만 +1 (코드 변경 없음) · `RELEASE_PROGRESS.md` 신설 |
| **staging** | 푸시 완료 |

---

### v25 · `0.7.5-internal` — 2026-08-20

| 항목 | 내용 |
|------|------|
| **Play 트랙** | 내부 테스트 |
| **AAB** | `dist/telecrm-play-0.7.5-internal-25.aab` |
| **SHA256** | `c8967912f5390694040c35af2f8d0be416b30bc8cf78a3abbaf87213723b0e1d` |
| **Git** | `6db7b20b` — chore(telecrm-android): 청소비서 마케터 앱 아이콘 교체 (v25) |
| **변경 요약** | Play 등록 3D 전화 아이콘 → `ic_launcher_foreground` · 배경 `#DEF4E7` · `brand/marketer-app-icon-512.png` |
| **staging** | 푸시 완료 |

---

### v24 · `0.7.4-internal` — 2026-08-20

| 항목 | 내용 |
|------|------|
| **Play 트랙** | (AAB 빌드 · 내부 테스트 업로드 가능) |
| **Git** | `87d2e0cd` — fix(telecrm-android): 잠금화면 PC 통화 알림 탭 시 번호 prefill |
| **변경 요약** | 알림 **탭** 시 `CallDispatchActivity`로 진입(번호·자동통화) · `TelecrmDispatchPendingStore` · MainActivity fallback |
| **staging** | 푸시 완료 |

---

### v23 · `0.7.3-internal` — 2026-08-20

| 항목 | 내용 |
|------|------|
| **Git** | `184a1836` — feat(telecrm): 휴대폰 수신 시 PC CRM 자동 고객 조회 |
| **변경 요약** | `POST /api/crm/mobile-incoming-ring` · WS `telecrm:incoming-ring` · Android `IncomingCallRouter` · PC `useTelecrmIncomingRingRealtime` |
| **staging** | 푸시 완료 |

---

### 서버·CRM (앱 버전과 별도) — 2026-08-20

| Git | 내용 |
|-----|------|
| `9b623d9a` | CRM 전화번호 lookup 시 접수란 **추가 필드**(주소·희망일·구조·메모·유입) 일괄 자동 채움 · `crmLookupApply.ts` · inquiry brief 필드 확장 |

> 다음 앱 빌드에 CRM 변경이 포함된 경우 버전 로그 **변경 요약**에 함께 적을 것.

---

### v18~22 · Play 전환기 (요약)

| versionCode | versionName | 메모 |
|-------------|-------------|------|
| — | — | `applicationId` → **`com.cbiseo.marketer`** (구 sideload `com.skcleantec.telecrm.internal` 와 별개) |
| 17 | `0.6.7-internal` | Railway sideload 매니페스트 bump |
| 18 | `0.6.8-internal` | 앱 내 업데이트 확인 버튼 · Play Protect 안내 |

---

### v0.6.x 이전 (sideload 중심 · 요약)

| 영역 | 주요 내용 |
|------|-----------|
| PC ↔ 폰 | `telecrm:dispatch` 통화·문자 · Foreground Service · 잠금화면 fullScreenIntent |
| CRM | customer-lookup · 작업 브랜드 · 90초 통화 추적 |
| 설치 | `/telecrm-app` · GitHub Release APK · Railway `TELECRM_APP_*` |

상세 커밋: `git log --oneline -- apps/telecrm-android/`

---

## Play 출시 로드맵 (체크)

- [x] Play Console 앱 생성 (`com.cbiseo.marketer`)
- [x] 스토어 아이콘 512 등록
- [x] 내부 테스트 AAB (v25)
- [ ] 비공개 테스트 AAB (v27) 업로드·테스터 초대
- [ ] SMS·통화기록 권한 양식 저장 (`GOOGLE_PLAY_TELECRM.md` §5)
- [ ] 앱 콘텐츠 §6 — 개인정보처리방침 URL · 데이터 보안 · 앱 액세스 (`GOOGLE_PLAY_TELECRM.md` §6 복붙)
- [x] Play AAB — `REQUEST_INSTALL_PACKAGES` 제거 (v27 `play` flavor)
- [ ] 프로덕션 심사·출시
- [ ] (선택) sideload `/telecrm-app` 안내를 Play 설치로 전환

---

## AAB 빌드 명령

```powershell
cd apps\telecrm-android
.\scripts\build-play-bundle.ps1
```

출력: `dist/telecrm-play-{versionName}-{versionCode}.aab` — **빌드 후 SHA256을 위 로그에 기록**.
