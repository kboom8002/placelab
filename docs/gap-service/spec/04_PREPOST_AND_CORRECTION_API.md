# 04 · 전후 측정·정정 API

## 전후
- `POST /v1/prepost` `{correlationId, target, baselineProbeId, publishedAt, schedule: quarterly|monthly}` → 재프로브 일정
- `GET /v1/prepost/{id}` → `{series: [{at, probeId, bands, verdictDist}], note: "변화 기술만, 인과 단정 없음"}`
## 정정·통지
- 통지: 공표·프로브 대상 브랜드에 통지(기존 통지권 흐름) — 서비스는 통지 발송 상태만 노출.
- `POST /v1/corrections` `CorrectionRequest{targetRef, claim, evidenceRef, requesterRole: brand_owner}` → 편집 큐
- `GET /v1/corrections/{id}` → `{status: received|reviewing|accepted|rejected|published, decidedAt}` — 내용·사유는 편집 게재면에서만.
규칙: 금지어에 "때문에·효과로·덕분에"(인과) 추가(`banned_terms`). 정정 처리는 편집 독립 — API로 결정 변경 불가.
