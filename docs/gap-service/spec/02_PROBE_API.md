# 02 · 프로브 API

- `POST /v1/probes` `ProbeRequest{correlationId, target{type, ref}, probeSet(ref | inline ≤40), models[], languages[], affect: true|false}` → `202 {probeId}`
- `GET /v1/probes/{id}` → `ProbeResult{status, verdicts[affect_verdict…], bands, denominators{queries, models, languages, method_version, axisSchemaVersion}}`
- 웹훅 `probe.completed {correlationId, probeId, resultRef}`
규칙: `target.type ∈ {brand, product, poi, content_set, alley}`(public_unit 없음). `affect=true`면 대상의 L2 좌표(ADR-0029 vibespec 정본)가 없으면 `unmeasurable`로 끝낸다 — 추정 0. 어휘 매핑·임계는 봉인(`sealed/`), API는 결과만. 금지 산출물: 점수·순위·등급·총점.
