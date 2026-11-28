# 03 · 공유 사전 등록 API

- `POST /v1/prereg` `PreregSubmission{correlationId, title, hypotheses[], questionContracts[], papHash, frozenAt, submitterRole}` → `prereg_record_ext` 생성, 동결.
- `GET /v1/prereg/{id}` 공개 열람(hash·질문·해소 규칙·상태) · `POST /v1/prereg/{id}/supersede`(새 레코드)
- `POST /v1/prereg/{id}/resolutions` `ResolutionRecord{contractRef, outcome, evidenceRef, resolvedAt, aggregateOnly: true}` → 웹훅 `resolution.recorded`
규칙: 동결 뒤 본문 수정 불가(트리거). 해소 데이터는 집계만(`aggregateOnly` 상수 true), 식별자 포함 시 거절. 제출자는 역할(`platform|lab|brand|researcher`)만 기록.
