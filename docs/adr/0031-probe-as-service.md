# ADR-0031 · 정동·사실 프로브를 외부 서비스로 열되, 요청자(테넌트)를 도메인 테이블에 저장하지 않는다

- **상태**: 채택
- **일자**: 2026-11-28 (제안 2026-11-07)
- **관련 문서**: [`ADR-0025`](./0025-local-radar-smb-discovery-track.md), [`ADR-0028`](./0028-affect-tier.md), `docs/PRD.md` FR-124

## 맥락
외부 연계 시스템(`aem-pdl` 등)이 브랜드·상품·POI·골목·콘텐츠 세트의 프로브 실행을 위임할 때, 요청 테넌트 정보가 측정 도메인 테이블에 섞이면 편집 독립과 재사용성이 훼손된다.

## 결정
1. `POST /api/v1/probes`는 대상(`brand`·`product`·`poi`·`content_set`·`alley` — `public_unit` 제외), 질의 세트, 모델, 언어만 받는다 (`tenant_id` 필드 포함 시 즉시 거부).
2. 요청자 참조(`requester_ref`)는 30일 자동 만료되는 요청 로그(`svc_requests`)에만 기록하며 `kb_*`·`kbl_local_*`·`preregistrations`·`probe_*`에는 절대 저장하지 않는다.
3. 응답(`ProbeResult`)은 4값 분포·밴드·분모(`queriesCount`, `model`, `language`, `methodVersion`, `axisSchemaVersion`)만 반환하며 `score`·`rank`·`grade` 키를 금지한다 (`INV-3`, `INV-14`).

## 근거
- 요청 로그와 측정 원장을 물리적으로 분리해야 누가 의뢰했는지와 무관하게 동일 판정 규칙이 보장된다.

## 결과
- `/api/v1/probes`와 `svc_requests`가 공익 방화벽을 침범하지 않고 외부 연계를 수행한다.
