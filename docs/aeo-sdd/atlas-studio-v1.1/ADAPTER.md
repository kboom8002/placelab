# KPlaceLab | 순위 관측, AI 인식 프로필, 방화벽 (1.1 추가분)

**AD-KPL-1.1 · KPL-3, KPL-4.** KPlaceLab 측정 리드가 소유하고 BSW 아틀라스 리드와 통합 관제 리드가 검토한다. 1.0 작업서(KPL-1·2, `atlas-studio-shared-v1/adapters/kplacelab/ADAPTER.md`)를 먼저 끝낸다. 세부 순위 설계는 K-AI 순위 세트(`kplacelab/docs/k-ai-rankings/`, B3 배치)에서 정한다.

## 현행 코드에서 시작할 곳

- `app/api/v1/probes/route.ts`, `lib/gap-service/index.ts`, `lib/measurement/`(수집·판독), `lib/kplacelab2/`.
- 차트 판정 사전: `docs/KPlaceLab_2_0_Repo_Kit_KO/dav1/shared/01_chart_registry.json`, `01_차트별_측정규칙.md`. 이 키트의 파일은 고치지 않는다.
- 페르소나 묶음: `docs/fan-prior/`(FPWP01~05). 질문 은행 경로는 4절 전환 규칙을 따른다.
- 2026-12-21 확인 기준으로 1.0 작업서의 사본(`docs/aeo-sdd/atlas-studio-v1/ADAPTER.md`)은 이 레포에 아직 없다. 1.1 사본은 `docs/aeo-sdd/atlas-studio-v1.1/`에 둔다.

## KPL-3 | 동결 세트로 관측하고, 승인표로만 발행한다

1. `ranking_parcel_set`을 읽기 전용으로 받아 계획 슬롯을 만든다. 판본이 다른 세트의 관측을 합산하지 않는다.
2. 차트 지표는 분자·분모·추정값·구간으로 계산한다. 합성 지수를 만들지 않는다.
3. 회차마다 안정성 값(`top1_flip_rate`, `engine_overlap_top5`)을 계산한다. 1위가 바뀌는 비율이 30%를 넘거나 겹침이 2개 이하이면 `stability.breach`(block)를 낸다.
4. 공개용 파일은 관제가 발급한 `publish_chart` 승인표가 있을 때만 만든다. 서명, 대상 해시, 유효 기간, 조건을 실행 직전에 대조하고, 쓴 뒤 `approval.used`를 낸다.
5. `fan_aggregate`와 `order_experiment`는 받지 않는다(`consumer_not_allowed`). 공개 차트 계산의 입력 목록을 회차마다 남기고, 그 목록에 팬 데이터가 없음을 시험으로 보인다.
6. 측정 운영자 화면과 API에서 고객 명단을 조회할 수 없게 한다. 모델 판본이 바뀌면 `model.changed`를 낸다.

## KPL-4 | AI 인식 프로필과 질문 은행 전환

1. 회차가 끝나면 대상 × 언어 × 모델 계열별 `ai_perception_profile`을 만들어 personalab, D-MOMENT, 관제, BSW에 보낸다.
2. `question_ai_perception` 묶음(페르소나 묶음 계약 v0.1)을 만들 때 질문 빈도는 BSW 필지 번호로 적는다.
3. **전환 규칙.** DMT-1, BSW-4, 이 티켓이 모두 끝나면 D-MOMENT에서 질문을 직접 받던 경로(fan-prior K02)를 닫는다. 그 전에는 옛 경로로 받은 질문을 읽기만 하고 새 질문 은행에 합치지 않는다.

| 원천 입력 | 담당 원장과 외부 전달 | 판정 보류 조건 |
|---|---|---|
| 순위 필지 세트 | BSW 동결 → KPlaceLab 관측 원장 | 판본 불일치, 사전 등록 없음 |
| 차트 지표·안정성 | KPlaceLab 계산 → 관제(경보), 승인 뒤 공개 파일 | 안정성 block 사건 열림 |
| AI 인식 프로필 | KPlaceLab → personalab·D-MOMENT·관제·BSW | 구간 없음, 측정 조건 누락 |

## 검증, 전환, 첫 PR

| 증거 | 실행과 통과 기준 |
|---|---|
| 문서 번들 | 1.1 패키지 루트에서 `python -X utf8 verify_release.py`. X-09, X-12, X-14의 예제가 통과한다 |
| 레포 회귀 | KPlaceLab 루트에서 `pnpm run test:invariants`, `pnpm run lint:spec`, 키트의 `python docs/KPlaceLab_2_0_Repo_Kit_KO/qa/verify.py` |
| 첫 PR | KPL-3의 판본별 슬롯 분리와 `fan_aggregate` 수신 거부부터 낸다 |
