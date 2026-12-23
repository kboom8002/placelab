# fan-prior v0.2 — 바뀐 것 한눈에

- 작성: 이상은(㈜디지털미디어네트워크) · 2026-12-21 · v0.2 · 상태: 제안
- v0.1 문서(2026-12-20)는 고치지 않았다. 이 파일이 v0.2의 목차다. v0.1과 v0.2가 다르면 v0.2를 따른다.
- 짝 문서: 공동 계약 1.1(사본 `docs/aeo-sdd/atlas-studio-v1.1/`), K-AI 순위 세트(`docs/k-ai-rankings/`), BSW 고도화 세트, personalab v0.2, D-MOMENT persona-loop v0.2

## 1. 왜 바꾸나

v0.1 뒤에 K-AI 순위가 생겼다. 순위 회차는 동결된 질문으로 매달 같은 대상을 측정하고, 그 결과를 공동 계약 1.1의 `ai_perception_profile`로 보낸다. fan-prior가 따로 측정하면 같은 대상을 두 번 측정하고 두 값이 어긋난다. 또 팬 질문이 BSW를 거쳐 오도록 바뀌었고, BSW가 AI 쪽 엔티티 페르소나를 따로 만든다. v0.2는 fan-prior를 이 셋에 맞춘다.

## 2. 바뀐 것

| 무엇 | v0.1 | v0.2 | 문서 |
|---|---|---|---|
| K02 D-MOMENT 팬 질문 반입 | D-MOMENT에서 바로 받음 | 전환일 뒤 받지 않는다. 팬 질문은 BSW 필지로 들어온다 | K11, FR-FP-12 |
| K01 질문 은행 | 동결 질문 + D-MOMENT 질문 | `question_id`에 BSW 필지 번호를 적는다. 출처(`source`)는 원래 출처를 그대로 둔다 | K11, FR-FP-12 |
| K03 AI 인식 프로필 | fan-prior가 측정 | 순위 회차의 측정을 다시 쓴다. 순위 필지에 없는 질문만 따로 측정하고, 그 값은 1.1 기록으로 보내지 않는다 | [ADR-0049](adr/0049-perception-profile-reuses-ranking-runs.md), K12, FR-FP-13 |
| K04 AI가 추정한 팬 값 | 별도 길(ADR-0044) | 별도 길 그대로. 1.1 기록, 순위, 데이터 상품 어디에도 들어가지 않는다 | K13, FR-FP-14 |
| BSW AI 쪽 페르소나와의 경계 | 없음 | kplacelab은 답의 분포를 측정하고, 페르소나 구조는 BSW가 만든다. fan-prior는 자기 페르소나 구조를 만들지 않는다 | K14, FR-FP-15 |
| 신인 사다리 | 없음 | L0~L5 값을 프로필의 지표로 싣는다 | K15, FR-FP-16 |

## 3. 그대로인 것

- 묶음 계약 v0.1 사본(`reference/contracts/`). 공동 계약 1.1에 해시로 등록돼 있다.
- ADR-0043~0045, K05~K10, FR-FP-04~11, TC-FP-01~17, G-FP1~5, FPWP01~05. 단 FR-FP-01(D-MOMENT 팬 질문 반입)은 전환일에 FR-FP-12로 대체된다.
- 코드 전환(1.1 기록 송신, 옛 질문 경로의 읽기 전용 처리)은 K-AI 순위 세트 KRWP06이 맡는다. 이 세트의 FPWP06은 fan-prior 산출물의 내용 규칙과 시험을 맡는다.

## 4. 새 문서

| 문서 | 내용 |
|---|---|
| [adr/0049](adr/0049-perception-profile-reuses-ranking-runs.md) | AI 인식 프로필은 순위 회차의 측정을 다시 쓴다 |
| [spec/07](spec/07_V0_2_CHANGES.md) | K11~K15, FR-FP-12~16, TC-FP-18~23, G-FP6 |
| [workpacks/FPWP06](workpacks/FPWP06.md) | v0.2 작업팩 |
| [traceability/fp_requirements_v0.2.csv](traceability/fp_requirements_v0.2.csv) | v0.2 추적표 |
| [prompts/ANTIGRAVITY_PROMPT_v0.2.md](prompts/ANTIGRAVITY_PROMPT_v0.2.md) | FPWP06 작업 프롬프트 |

## 5. 밝혀 둘 점

가설 단계의 제안이다. 사람 검토가 없었고 측정과 송신은 0건이다. 순위 회차의 질문이 팬 페르소나에 쓰기에 충분한지는 확인하지 않았다(1월 시험 뒤 TC-FP-20에서 확인).
