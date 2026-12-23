# ADR-0042 · KPlaceLab 2.0 업종별 수직 실측·증거 원장·통계·격리 아키텍처

- **상태**: 채택
- **일자**: 2026-12-18
- **관련 문서**: `AGENTS.md` INV-1 ~ INV-18, [`ADR-0039`](./0039-bsw-probe-wire-idempotency-and-caller-auth.md), [`ADR-0040`](./0040-private-slot-attestation-contract.md), [`ADR-0041`](./0041-nonbrand-topic-exploration-and-bcp47-tags.md), `docs/PRD.md` FR-130 ~ FR-143, `docs/KPlaceLab_2_0_Repo_Kit_KO/02_ARCHITECTURE.md`

## 맥락
1. 기존 `379b37f`의 `x03-reconciler.ts`와 `stats.ts`는 계획 슬롯 중복 격리, 미채택(`adopted=false`)·무증거(`evidenceRef=null`) 거부, 미인용 주장 지지(`Mc <= C`) 차단, 동일 `clusterId` 병합 및 `0/0 → null`·질문군 동등 가중 평균(45% vs 호출 평균 81.82%) 요구사항과 불일치했다(`qa/baseline.mjs` 6건 RED).
2. 디스패치 K-STAR(12종 차트 및 한영 겹침률 `D`), K-BEAUTY(3카테고리 6지표), 제주 사계 K-PLACE(6지표 및 다중 구간 일정), 의료 비공개 검수 정책(`M01`)을 기존 공공 측정(`jeongdap`) 및 `DAV-1` 외부 계약 호환성을 깨지 않고 수직 통합해야 한다.
3. 시연 고정 수치(`클린보틀`, `2026-10-17` 고정 측정일, `setTimeout` 가짜 재측정)와 실제 운영 실행·내보내기가 섞일 경우 비실측 수치가 외부 납품물로 유출될 위험이 있다.

## 결정
1. **외부 `DAV-1` 보존과 내부 `KPL2-1` 판본 분리**:
   - `/api/v1/probes` 및 `dav1/contract/{plan,events,verdicts}.schema.json`은 스타 전용 `DAV-1` 외부 호환 규약을 유지한다.
   - 내부 집계 패킷 및 B·C·M 산출물은 `contracts/packet.schema.json` 기반 `KPL2-1` 판본을 사용하며, `planned >= valid = success + failed + unknown + ineligible`, `0/0 → estimate: null`, `HOLD` 사유 필수, 비실측(`synthetic`/`replay`) 외부 공개 차단을 서버에서 강제한다.
2. **시연/실측 및 공공/고객/의료 4중 격리**:
   - 모든 데이터와 스냅샷은 `origin`(`synthetic | replay | live`)과 `workspace_id`를 필수로 갖는다.
   - 의료기관·시술·의료진 대상은 `audience = 'medical_private'`로 강제 격리하고, Place/추천/순위/홍보 API 우회 및 개인 진료 질의를 서버·DB·내보내기 전 계층에서 차단한다.
3. **단일 트랜잭션 채택·5계층 출처·블라인드 판독**:
   - `reconcileX03Window` 및 `AdoptionLedger`는 중복 계획을 전량 격리하고, `adopted === false`·`evidenceRef === null`·`payloadHash` 변조를 거부하며, `Mc`는 `targetCited === true`일 때만 증가시킨다.
   - `computeClusterBootstrapCI`는 동일 `clusterId`를 병합하고 빈 입력에 `null`을 반환하며, 기본 추정량으로 질문군 동등 가중(`equal_cluster`)을 사용하고 부트스트랩 내부에서도 동일 추정량을 계산한다.
4. **원자적 비용 예약 및 Fail-Closed 운영 제어**:
   - `DRAFT → FROZEN → QUEUED → RUNNING → COLLECTED/PARTIAL → REVIEWED → SEALED` 상태 전이, 모델 단가 버전 미등록 시 즉시 중단, `429/5xx` 최대 2회 재시도(정상 거절 재시도 금지), 중단/킬스위치 시 기존 증거 보존을 적용한다.

## 결과
- `baseline.mjs` 6건의 RED가 모두 제품 결함 수정 및 회귀 테스트로 보호되며, `qa/acceptance.csv` 46건과 `DAV-1` `G01~G16` 전 항목을 오프라인 대역 및 API/UI 계층에서 재현·검산할 수 있다.
- 실제 외부 유료 API 호출, 운영 DB 적용, 보도/배포는 명시적 승인 전까지 `BLOCKED` 및 `HOLD` 상태로 유지된다.
