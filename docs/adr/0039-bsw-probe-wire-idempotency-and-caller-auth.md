# ADR-0039 · BSW × KPlaceLab 프로브 전송 계약 정렬, 멱등 접수 원장 및 비식별 호출자 권한 모델

- **상태**: 채택
- **일자**: 2026-12-14
- **관련 문서**: `AGENTS.md` INV-6 · INV-7 · INV-13, [`ADR-0031`](./0031-probe-as-service.md), [`ADR-0038`](./0038-serverless-stateless-ledger-and-unified-safe-http.md), `docs/PRD.md` FR-125, `docs/aeo-sdd/kpl-preflight-v1/KPlaceLab_BSW_Preflight_Work_Order_KO.md` (K01·K02·K03)

## 맥락
격리 계약 시험에서 세 가지 구조적 결함이 확인되었다.
1. `ProbeRequest.schema.json`의 `not.anyOf` 분기에 `required: ["requestedOutputs"]`가 없어 선택 필드 생략이 JSON Schema에서는 실패하고 Zod에서는 통과하며, `target.ref` 공공기관 prefix 거부 및 빈 모델명 검증이 양쪽 검증기 간에 불일치했다.
2. 호출자 인증 비밀값과 `x-caller-ref`가 분리되지 않아 비밀키가 요청자 참조에 실려도 차단되지 않았고, 동일 참조 요청 재제출 시 매번 새 `probeId`를 발급하며 DB 저장이 실패해도 가짜 `completed` 영수증을 반환했다.
3. 30일 보존 기한이 지나 `svc_requests` 요청자 식별자가 파기된 뒤에도 기존 지문의 작업을 재집행하면 중복 과금·중복 실행이 발생할 수 있었다.

## 결정
1. **JSON Schema ↔ Zod 100% 동치 계약 (`K01`)**: `ProbeRequest.schema.json`과 Zod `ProbeRequestSchema`가 `requestedOutputs` 생략, `target.ref` 공공단위 prefix 차단, 비어 있지 않은 모델명, `probeSet.ref` vs `inline` 배타성에서 동일한 결과를 내도록 정렬한다.
2. **서비스 신원 인증과 불투명 `callerRef` 분리**: `Authorization: Bearer` 서비스 키 검증(신원)과 `x-caller-ref`(비밀값·테넌트/상품 ID 금지)를 엄격히 분리하고, 조회·증표 API(`GET /api/v1/probes/:id*`)는 `svc_requests.caller_identity_hash` 소유권을 검증한다.
3. **원자적 멱등 원장 및 30일 만료 묘비(`K02`)**: `accept_service_probe_request` RPC가 `svc_requests`(30일 만료 대상 요청자 참조)와 `svc_probe_jobs`(비식별 지문·내부 상태·영구 묘비)를 한 트랜잭션에 저장한다. 동일 지문은 동일 `probeId`를 반환하고, 동일 키·다른 본문은 `409`, DB 저장 실패는 `503`으로 거부한다.
4. **동기 `201` 하위 호환 및 비동기 `202` Opt-in**: 기존 `v1` `201` 소비자를 깨뜨리지 않되 `Prefer: respond-async` 시 `202` + 상태 조회 + `svc_webhook_outbox` 비식별 통지(`probe.completed`)를 제공한다.

## 근거
- 요청자 식별 정보는 `svc_requests`에 한정해 30일 뒤 마스킹하면서도, 비식별 `request_fingerprint`를 도메인 실행 원장(`svc_probe_jobs`)에 보존해야 법적·프라이버시 격리와 재과금 방지를 동시에 만족할 수 있다.

## 결과
- `40+1` 배치 계약 불일치, 비밀키 로그 유출, 재시도 중복 과금, DB 장애 중 가짜 완료 반환이 원천 차단된다.

## 되돌리는 조건
- v1 동기 소비자가 모두 `202` 비동기 흐름으로 이관 완료되면 `v2` 계약에서 동기 완료 경로를 단계적으로 폐지한다.
