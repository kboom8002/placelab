# 07 · 테스트와 게이트

작업 묶음은 자기 게이트를 통과해야 다음으로 넘어간다. 게이트의 증거는 명령의 출력이다. "통과했다"는 말만으로는 인정하지 않는다.

## 공통 (모든 게이트)

| 검사 | 명령 | 기준 |
|---|---|---|
| 팩 검증 | `python3 docs/answerray/spec/tools/validate_answerray.py` | `errors: 0` |
| 불변식 | `pnpm test:invariants` | 기존 22개 + 신규가 모두 통과. 기존 테스트 파일을 고쳤다면 사유 보고 |
| 형식 | `pnpm lint` · `pnpm build` | 오류 0 |
| 방화벽 | `semgrep --config docs/answerray/spec/semgrep/answerray-firewall.yml lib app` | 발견 0 |
| 범위 | `git diff --name-only` | 작업 묶음의 "건드리는 파일" 안 |

## 게이트

| 게이트 | 작업 묶음 | 검사 |
|---|---|---|
| G-A0 | AWP00 | WP00 §3 의 실측 항목 7개가 `[미실행]` 이 아닌 값으로 채워짐. RLS 조치 방침과 열린 항목 O-1 ~ O-7 의 결정이 기록됨. 코드 변경 0 |
| G-A1 | AWP01 | 마이그레이션이 로컬 DB 에 적용되고 되돌려짐. 신호 수정·삭제가 거부됨. 판정 불가와 사유의 짝, 우리 수집기 거부 시 본문 없음, 정부 도메인 거절 제약이 동작. 익명 0행 · 구성원은 자기 테넌트만 · 구성원 쓰기 거부. Zod 계약이 반례 15건을 모두 거절 |
| G-A2 | AWP02 | 순수 모듈이 사례 11건의 `expected.json` 과 같은 결과를 냄. robots 사례 10건 통과. 정부 도메인과 미등록 호스트는 요청 0건으로 거절. 내부 주소·비허용 포트·등록 도메인 밖 리다이렉트에서 요청 0건. 우리 수집기 거부와 robots 판정 불가에서 본문 요청 0건. 모든 요청의 이름이 `SCANNER_UA`. `package.json` 에 금지 의존 없음 |
| G-A3 | AWP03 | 3값 진단이 사례 11건의 `diagnosis` 와 일치. 불리언 입력에서 기존 MAPS 테스트(MG-1 ~ MG-8) 그대로 통과. 시드 경로의 간극 작업이 `seed` 로 표시됨. 화면 문구가 전부 `ui_copy` 에서 옴. 신호 조회 API 가 비구성원에게 403. 코어가 `lib/maps/signals` · `lib/maps/billing` 을 가져오지 않음 |
| G-A4 | AWP04 | 실행물의 정본 밖 숫자 0. 반례 실행물 2건이 걸림. `unreviewed` 정본은 `[확인 필요]`. `riskWeight` 4 이상 속성 제외. 화면 글과 JSON-LD 의 값 일치. `lintMapsCopy` 통과. 재수집으로 `verified_crawl_at` 이 채워지는 경로와 채워지지 않는 경로 둘 다 테스트 |
| G-A5 | AWP05 | `EVIDENCE.md` 에 C-14 가 `미검증` 으로 등록됨. 사전 등록 문서가 공개 경로에 있음. 무료 점검이 적격성 탈락 시 요청 0건, 통과 시 요청자 도메인의 신호만 돌려줌. 응답에 다른 테넌트의 수치·고유 주소·합산 값 없음. 대조군 없는 전후는 `exploratory_no_control` |

## 신규 불변식 테스트

`tests/invariants/answerray-signals.test.ts` 하나를 만들고 `run-all.ts` 에 한 줄로 등록한다 (`patches/run-all_registration.md`). 안에서 다음을 본다.

1. 사례 11건 — 순수 모듈의 출력이 `expected.json` 과 같다
2. 반례 15건 — Zod 계약이 모두 거절한다
3. robots 사례 10건
4. 실행물 3건 — 통과 1, 거절 2
5. `ui_copy.ko.json` 에 금지어가 없다 (`FORBIDDEN_WORDS` + `MAPS_EXTRA_FORBIDDEN_PHRASES` + `banned_terms.json`)
6. `lib/maps/signals/**` 가 `lib/maps/billing` · `lib/kbrandlab` 을 가져오지 않는다
7. `lib/maps/core/**` 가 `lib/maps/signals` 를 가져오지 않는다

테스트는 네트워크를 쓰지 않는다. 요청이 필요한 검사는 `fetch` 를 주입해 요청 횟수와 헤더를 센다.

## 보고 양식 (작업 묶음마다)

```
변경 파일:
테스트: (명령과 출력 마지막 줄)
validate_answerray: errors: N
게이트: G-A? 통과 / 미통과 (미통과 항목)
추적표 갱신: ARAY-R?? → done
미확인 사항: (한 단락)
```
