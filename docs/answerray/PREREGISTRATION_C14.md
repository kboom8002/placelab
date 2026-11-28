# 사전 등록 · C-14 (ARAY-H1 ~ H3) 페이지 신호와 AI 답변 정본 일치·공식 인용 관련성 검증

- **사전 등록 ID**: `prereg-2026-11-aray-c14`
- **연결 주장**: `docs/EVIDENCE.md` `C-14 (ARAY-H1–H3)` (현재 상태: **미검증**)
- **근거 ADR**: `ADR-0009` (`INV-11`), `ADR-0034`, `ADR-0035`, `ADR-0036`
- **사전 등록 공개일**: `2026-11-28`
- **측정 시작일**: 미정 (첫 민간 승인 테넌트 코호트 확보 후 개시 — `published_at <= started_at` 준수)

---

## 1. 검증 가설 (`ARAY-H1` ~ `ARAY-H3`)

| 가설 ID | 가설 진술 | 분석 단위 | 주 결과 지표 |
|---|---|---|---|
| **ARAY-H1** | 정본 값이 공식 페이지의 초기 응답 글자로 존재하는 속성(`in_raw_text = 'yes'`)은 그렇지 않은 속성(`in_raw_text = 'no'`)보다 AI 응답의 정본 일치율(`factualRate`)이 높다 | 속성 (엔티티 × `prop_key`) | `factualRate` (`computeMapsMetrics`, `asserted` 제외) |
| **ARAY-H2** | `P4_html_table_jsonld` 실행물을 배포하여 재수집에서 `in_raw_text`가 `'no' → 'yes'`로 전환 확인(`verified_crawl_at` 기록)된 처리군 속성은 동일 테넌트 내 미배포 대조군 속성보다 `factualRate` 상승 폭이 크다 | 속성 (처리군 vs 동일 테넌트 `control_attribute`) | `estimateMapsEffect` 이중차분 순변화(`didNetEffect`) |
| **ARAY-H3** | `robots.txt`의 검색 색인 수집기 선언(`robots_search_index`)이 닫힌(`blocked_all` · `blocked_selective`) 도메인은 열린(`open` · `no_file`) 도메인보다 공식 도메인 인용률(`officialCitationRate`)이 낮다 | 등록 도메인 (`host`) | `officialCitationRate` |

---

## 2. 측정 설계 및 고정 파라미터

- **신호 수집 방법론 버전**: `aray-lens1-v0.1.0` 고정 (`SCANNER_UA`, 자바스크립트 미실행, `robots.txt` 거부·판정 불가 시 본문 미수집). 버전이 다른 신호는 전후 비교에 섞지 않는다 (`ARAY-INV-09`).
- **최소 표본 크기**: 속성 **40개 이상** `[가설 값]`. 표본 수가 40개 미만인 상태에서 산출되는 수치는 `탐색적`으로만 분류하며 가설 검증 결론에 쓰지 않는다.
- **측정 시점**: 실행물 배포 전 기준선 1회, 재수집 배포 확인(`verified_crawl_at`) 이후 4주 시점 1회 `[가설 값]`.
- **모델 갱신 통제**: 측정 창 내 비공개 카나리 지문 드리프트(`modelUpdateSuspected = true`) 감지 시 시계열을 구간 분리(`segmented_by_model_update`)하고 단독 개입 효과 단정을 차단한다.
- **대조군 부재 처리**: 비개입 대조군 속성이 없는 테넌트는 `exploratory_no_control`(`effectClaimAllowed = false`)로만 기록한다.

---

## 3. 반증 조건 및 중단 규칙

- **반증 조건 (결과 확인 후 변경 금지 · `INV-11`)**:
  - `ARAY-H1`: 두 집단 간 `factualRate` 차이의 95% 신뢰 구간이 **0을 포함하거나 음수**일 때.
  - `ARAY-H2`: `estimateMapsEffect`의 `didNetEffect` 95% 신뢰 구간이 **0을 포함하거나 음수**일 때 (`ADR-0034` 되돌리기 조건 검토 연동).
  - `ARAY-H3`: 두 집단 간 `officialCitationRate` 차이가 **반복 잡음 바닥(`repeatNoiseFloor`)보다 작을 때** (`ADR-0036` 관측 우선 규칙 유지 근거).
- **중단 규칙**: 사람 판정자 간 일치도(Krippendorff $\alpha$)가 내부 하한선 **0.667 미만**으로 떨어지면 발행을 즉시 중단하고 판정 지침 재점검 후 재등록한다.
- **공표 약속**: 가설이 기각되더라도 조용히 철회하지 않고 `docs/EVIDENCE.md` `C-14` 상태를 `반증됨`으로 갱신해 공개한다. 보고서에서는 항상 **신호의 변화(글자 확인 사실)**와 **답변의 변화(대조군 추정 결과)**를 별도 문단으로 분리해 적는다.

---

## 4. 렌즈 1 휴리스틱 임계값 재보정 계획 (`spec/02 §5`, `AWP05`)

현재 `aray-lens1-v0.1.0`의 두 휴리스틱 임계값(`spa_shell_suspected`: 본문 200자 미만 & 스크립트 ≥ 1 & 빈 루트 컨테이너 / `image_dominant_suspected`: 본문 400자 미만 & 이미지 ≥ 3 & 대체 텍스트 10자 미만 비율 ≥ 0.5)은 출발 가설 값이다.

1. **표본 수집**: 승인된 민간 테넌트 페이지 60개 이상에서 운영자 수동 판정(실제 CSR 빈 껍데기 여부, 통이미지 안내문 여부)과 렌즈 1 출력의 교차표를 만든다.
2. **보정 기준**: 거짓 양성률(정상 SSR 페이지를 `spa_shell_suspected = 'yes'`로 오분류하는 비율) 10% 이하를 우선 제약으로 두고 임계값을 조정한다.
3. **버전 상향 원칙**: 임계값이나 판정 조건을 1개라도 바꾸면 `aray-lens1-v0.2.0` 이상으로 `method_version`을 올리고, 이전 버전 신호와 자동 전후 비교하지 않는다 (`ARAY-INV-09`).
