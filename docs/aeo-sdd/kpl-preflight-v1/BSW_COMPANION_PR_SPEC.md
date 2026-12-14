# BSW 동반 PR 명세 (`C:/Users/User/bsw` 대상 · K01 · K03 · K06)

기준 커밋: `bsw@21a907ed` ↔ `kplacelab@a26d9c3+preflight` · 관련 티켓: `K01`, `K03`, `K06`, `X-03`, `X-04`

이 문서는 KPlaceLab 워크스페이스 밖 형제 레포지토리(`C:/Users/User/bsw`)에서 병행 머지해야 할 변경 사항을 파일 단위로 명세한다. KPlaceLab 측 검증기, 원자적 접수 원장(`accept_service_probe_request`), 비공개 슬롯 판독 증표(`GET /api/v1/probes/:id/attestations`), X-03 채택 집합 정산기(`lib/gap-service/x03-reconciler.ts`), 교차 계약 Fixture([bsw_41_natural_batch.json](file:///c:/Users/User/kplacelab/docs/gap-service/spec/fixtures/cross-repo/bsw_41_natural_batch.json))는 KPlaceLab 레포에서 선행 완료되었다.

## 1. 변경 대상 파일 4종 및 정확한 패치 요건

1. **`lib/atlas/adapters/kplacelab-adapter.ts` (`K01`, `K06`)**
   - `dispatchNaturalBatchToKPlaceLab` 발신 본문을 KPlaceLab `ProbeRequestSchema`와 1:1 정렬:
     - `probeSet`: `{ inline: string[] }` (1..40 문자열 배열; 객체 배열 금지; `target_url`·`rubric` 제거 유지) 또는 `{ ref: string }`.
     - 필수 필드: `correlationId`, `target: { type, ref }`, `models: string[]`(공백 제외 1~6), `languages: string[]`, `affect: boolean`, 선택 `requestedOutputs`.
     - 혼합 언어 배치를 한 번에 보내 `models × languages` 의도치 않은 교차 실행이 일어나지 않도록 `(language, surfaceId, model)` 동질 그룹으로 분할한 뒤 최대 40문항씩 청크 (`41 → 40 + 1`).
   - 인증 헤더 분리: `Authorization: Bearer <KPL_SERVICE_TOKEN>` 과 불투명 참조 `x-caller-ref` 분리 (`x-caller-ref`에 `apiKey` 전달 금지).
   - `reconcileObservations(plans, events)`:
     - `plan`이 없거나(`T=0`) 타 트랙(`injected`) 슬롯으로 들어온 자연 이벤트는 격리 (`N <= T` 보장).
     - 선행 채택(`adopted: true`) 인용 뒤에 후행 미채택 비인용(`adopted: false`)이 도착해도 기채택 레코드를 덮어쓰지 않음.
     - `transport_failed`, `empty_output`, `unrecognized_format`은 `failedSlots`로 분리하고 `preservedUnattemptedSlots`에 남기지 않음.

2. **`lib/atlas/contracts/contract-pipeline-service.ts` (`K06`, `X-03`)**
   - 322–379행의 `natural_citation_count + 1` 이벤트 누적 방식을 **창 전체 고유 채택 슬롯 집합 재계산**으로 교체:
     - `ContractLedgerService`가 `accepted` 일 때뿐 아니라 집계 단계 장애 후 동일 `delivery`를 `replayed` 받았을 때도 미완료 집계 복구만 멱등하게 재계산해 최종 `natural_citation_count = |{ s in adoptedSlots | s.targetCited && !s.adOnly }|` 가 항상 **1**이 되게 보장.
     - 수신 메시지 카운트와 슬롯 시도 수(`attempts`)를 분리 보존.

3. **`supabase/migrations/20261221_atlas_v1_foundation.sql` 후속 신규 마이그레이션 (`K03`, `K06`)**
   - 기존 마이그레이션을 고치지 않고 새 마이그레이션을 추가해 `atlas_planned_slots` 유일 제약에 `panel_id` 포함:
     - `(workspace_id, panel_id, panel_revision, window_id, slot_id)` 복합 유일키 적용 및 기존 행 백필.
     - 서로 다른 2개 패널이 같은 `slot_id`·`panel_revision`·`window_id`를 써도 상호 덮어쓰기 `0`건 보장.

4. **`app/api/v2/atlas/[...route]/route.ts` (`K06`)**
   - 273–291행에서 호출자 옵션 `body.targetCited` 만으로 인용 건수를 올리지 않도록 차단하고, KPlaceLab `GET /api/v1/probes/:id/attestations` 의 승인된 슬롯 증표(`SlotAttestation v1`)를 조회해 일치 여부를 검증한 경우에만 반영.

## 2. BSW 레포 검수 명령
```powershell
npm exec -- vitest run tests/unit/atlas-at04-x01-x03-x04-kplacelab.test.ts tests/unit/preflight-p06-natural-isolation-x03.test.ts tests/unit/atlas-shared-contracts-v1.test.ts
npm exec -- vitest run tests/integration/atlas-wave3-durability-and-outbox.test.ts
npm run typecheck
```
