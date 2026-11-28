# ADR-0033 · 전후 측정은 발행 시점 등록과 주기 재프로브로, 인과 단정 없이 시계열만 반환한다

- **상태**: 채택
- **일자**: 2026-11-28 (제안 2026-11-07)
- **관련 문서**: [`ADR-0017`](./0017-two-public-metrics-no-composite.md), [`ADR-0031`](./0031-probe-as-service.md), [`ADR-0037`](./0037-migration-chain-recovery-and-namespace-isolation.md), `docs/PRD.md` FR-124

## 맥락
콘텐츠·정본 발행 전후의 정동·사실 분포 변화를 추적할 때 대조군 없는 전후 차이를 인과("발행 때문에 개선됨")로 서술하면 `EVIDENCE.md` C-4·C-8·C-14 원칙에 위배된다.

## 결정
1. `POST /api/v1/prepost`는 비공공 대상(`brand`·`product`·`poi`·`content_set`·`alley`), 발행 시각, 기준 프로브 세트를 등록해 주기(`monthly`·`quarterly`) 재측정 시계열(`prepost_schedules`, `prepost_series`)을 기록한다.
2. 결과는 시점별 밴드와 4값 분포만 기술하며 인과 단정 어휘와 종합 점수를 금지한다.
3. 브랜드 소유자의 정정 요청(`POST /api/v1/corrections`)은 공공 지자체 정정 테이블(`public.corrections`)과 분리된 `svc_corrections`에 기록하고 처리 상태만 노출한다.

## 근거
- 전후 시계열 기록과 대조군 기반 순효과 주장을 엄격히 분리해 과장 광고 전용을 차단한다.

## 결과
- `prepost_schedules`, `prepost_series`, `svc_corrections`를 통해 민간 전후 추적과 정정 절차가 공공 트랙과 독립 운영된다.
