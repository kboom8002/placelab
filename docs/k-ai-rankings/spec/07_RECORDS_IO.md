# 07 공동 계약 1.1 기록 송수신

상태: 제안 · v0.1. 공동 계약 1.1 KPlaceLab 작업서(KPL-3·4)를 구체화한다.

## 1. 받는 것

| 기록 | 보내는 곳 | 처리 |
|---|---|---|
| `ranking_parcel_set` | BSW | 스키마·서명 확인 → 계획 슬롯 생성(판본별로 분리) → `run.completed`까지 같은 판본으로만 관측 |
| `ai_entity_persona` | BSW | 비공개 진단(K-pop AV05 스타 이미지)에만 저장. 공개 계산 입력 목록에 넣지 않는다 |
| `approval_token` | 관제 | 공개 파일 생성 직전에 대조. 서명, 대상 해시, 유효 기간, 조건(`legal_check`, `paying_customer_count`, `prenotice_recorded`) |
| `fan_aggregate`, `order_experiment`, `fan_question_demand` | — | 받지 않는다. 거부 코드 `consumer_not_allowed`와 요청 식별자만 남긴다 |

## 2. 보내는 것

| 기록 | 받는 곳 | 언제 |
|---|---|---|
| `ai_perception_profile` | personalab, D-MOMENT, 관제, BSW | 회차 계산 뒤. 대상 × 언어 × 모델 계열마다 |
| `question_ai_perception` 묶음(페르소나 묶음 계약 v0.1) | personalab | 회차 계산 뒤. 질문 빈도는 BSW 필지 번호로 |
| `ops_event` | 관제 | `run.completed`, `stability.breach`, `model.changed`, `correction.requested`, `correction.resolved`, `cost.threshold`, `review_hours.threshold`, `gate.ready`, `publication.ready`, `approval.used`, `guardrail.violation` |

## 3. 공개 계산 입력 목록

회차마다 공개 차트 계산에 들어간 기록의 종류와 ID를 파일 하나로 남긴다(`inputs.json`). 허용되는 종류는 관측 원장 행과 판독 기록뿐이다. 목록 생성기는 다른 종류가 섞이면 실패한다. 감사자와 관제는 이 목록을 읽을 수 있다.

## 4. 질문 은행 전환

D-MOMENT가 질문을 kplacelab으로 바로 보내던 설계(fan-prior K02)는 DMT-1, BSW-4, KPL-4가 끝나면 닫는다. 그 전에 옛 경로로 받은 질문은 읽기만 하고 새 질문 은행에 합치지 않는다. 경로를 닫은 날을 결정 원장에 남긴다. fan-prior 문서의 고침은 B6 배치에서 한다.

## 5. 기존 코드에서 시작할 곳

- 관측: `app/api/v1/probes/route.ts`, `lib/gap-service/index.ts`, `lib/measurement/`(`collector-websearch.ts`, `verifier.ts`, `runner.ts`)
- 진단·보고: `lib/kbrandlab/`(`types.ts`, `reports/templates.ts`), `lib/reports`, `app/api/export`
- 전후 비교: `lib/gap-service`, `lib/jeongdap/did.ts`
- 2.0 엔진: `lib/kplacelab2/`
