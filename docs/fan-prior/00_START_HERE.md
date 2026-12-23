# fan-prior · 시작하기 — 팬 페르소나용 AI 쪽 사전 재료 (kplacelab)

- 작성: 이상은(㈜디지털미디어네트워크) · 2026-12-20 · v0.1 · 상태: 제안(모든 작업팩 `planned`)
- 넣을 위치: `kplacelab/docs/fan-prior/` · 기존 `AGENTS.md`, `docs/adr`, `docs/measurement-spec`, KPlaceLab 2.0 문서를 덮어쓰지 않는다. ADR 세 편은 `docs/adr/0043~0045`로 옮겨 넣을 제안본이다.
- 짝 문서 세트: `personalab/docs/dmoment-persona-loop/`(정본 계약), `d-moment/docs/persona-loop/`
- 코드·마이그레이션 실행·공표·수집을 포함하지 않는다.

한 줄: K-STAR 수직 측정이 이미 만드는 것(동결 질문, AI 답 판정, 인용 출처)을 팬 페르소나의 사전 재료로 묶어 personalab에 보내고, AI가 추정한 팬 값을 실측과 섞이지 않는 별도 길로 만들고, 가설을 사전 등록한다.

## 1. kplacelab에 더할 것 (10가지)

| 번호 | 더할 것 | 지금 있는 것 | 작업팩 |
|---|---|---|---|
| K01 | 팬 질문 은행: 동결 질문 + D-MOMENT가 보낸 실제 팬 질문을 합쳐 빈도와 함께 내보내기 | K-STAR 질문 세트, `language-registry.ts` | FPWP01 |
| K02 | D-MOMENT 팬 질문 반입(질문 문장·종류·건수만) | D-MOMENT와의 측정 질문 교환 | FPWP01 |
| K03 | AI 인식 프로필 내보내기: 대상 × 언어 × 모델별 판정 분포, 안정성, 속성 | `verticals/star.ts`, `stats-engine.ts`, `exports.ts` | FPWP01 |
| K04 | AI가 추정한 팬 값: 여러 모델 계열에 나라·집단별 팬의 반응을 물어 분포로 받는 별도 길 | `execution-engine.ts`, `provider-registry.ts`, `origin-guard.ts` | FPWP02 |
| K05 | 출처 지도: AI가 팬 질문에 답하며 인용한 출처의 목록, 인용 횟수, robots 판정, 공식 API 유무 | 인용 증거 원장(`adoption-and-provenance.ts`), `robots_verdict` | FPWP03 |
| K06 | 팬 페르소나 가설 HP1~HP10의 사전 등록 | 사전 등록 표와 API(ADR-0030·0032) | FPWP04 |
| K07 | 묶음 쓰기·해시·내보내기 원장 | `exports.ts`, 서비스 원장 | FPWP04 |
| K08 | 페이지 수정 뒤 다시 측정해 바뀐 AI 인식 프로필 보내기 | `remeasurement.ts`, 전후 측정 API(ADR-0033) | FPWP04 |
| K09 | 언어별 표기 목록: AI가 그 언어로 대상 이름·팬덤 이름·용어를 어떻게 적는지 | `verticals/star.ts`, `language-registry.ts` | FPWP05 |
| K10 | 응용 가설 HP11~HP13의 사전 등록(언어권 초안, 화면 검사, 화면 감성값) | 사전 등록 표와 API | FPWP05 |

## 2. 읽는 순서

| 순서 | 문서 | 왜 |
|---|---|---|
| 1 | `reference/DESIGN_SUMMARY.md` | 전체 설계와 가설 |
| 2 | `reference/LEGAL_LINES.md` | 넘지 않는 선 |
| 3 | `AGENTS_addendum.md` | 이 세트에서 지킬 방화벽 |
| 4 | `adr/0043`~`0045` | 제안 결정 |
| 5 | `reference/contracts/BUNDLES.md` | 묶음 계약(정본은 personalab) |
| 6 | `spec/01`~`06` | 범위, 질문·인식, AI 추정, 출처 지도·사전 등록, 시험, 응용 지원 |
| 7 | `WORK_ORDER.md`, `workpacks/`, `prompts/` | 작업 지시 |

## 3. 가장 먼저 할 일

1. ADR-0043~0045의 채택 여부를 확인한다. 특히 0044(AI가 추정한 팬 값은 측정이 아니다)가 채택되지 않으면 FPWP02를 시작하지 않는다.
2. `python3 docs/fan-prior/reference/contracts/validate_bundles.py --self-test`가 통과하는지 본다.
3. K-STAR 수직 측정의 실제 표·파일 이름을 확인해 이 세트의 이름을 보정한다.

## 4. 공개 담론 수집은 여기서 하지 않는다

공개 팬 담론을 모으고 코딩하는 일은 personalab이 자기 수집 경로로 한다. kplacelab은 AI가 실제로 기대는 출처가 어디인지 알려 주는 출처 지도만 만든다. 이 저장소의 INV-5(차단을 우회하지 않는다)와 INV-6(AI 응답 원문을 공개 경로로 내보내지 않는다)을 그대로 지키기 위해서다.
