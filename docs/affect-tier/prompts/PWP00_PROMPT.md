# 구현 지시서 · PWP00 · ADR 채택 · 계약·어휘표 v0.1 · prereg 확장 · 린트

## 읽을 것 (순서)
`AGENTS.md`(INV-1~7) → `docs/measurement-spec/README.md` §0 → `docs/affect-tier/WORK_ORDER.md` → `workpacks/PWP00.md` → adr/0028~0030 · spec/01·02·04 · spec/schema · db/ → `AGENTS_addendum.md`

## 먼저 할 일
구현 전에 **계획**을 올린다: 바꿀 파일, 마이그레이션·규격 영향, 테스트, 되돌리기. 승인 후 진행.

## 제약
- 산식·임계·가중을 저장소 어디에도 적지 않는다(`sealed/`). 금지 키(`score`·`rank`·`grade`·`weight`…)·금지 표현 린트 통과.
- 언어 모형은 어구 추출까지만. `judged_by`는 `rule`만.
- 공공기관 층(`units`·`probe_*`·`observe_*`)을 건드리지 않는다. 공익↔상업 방화벽 유지.
- 응답 원문·사람 데이터는 공개 경로에 0.
- 스테이징만. 운영 반영·공표·수집은 별도 승인(사전 등록·통지 선행).

## 완료 증거 (PR 본문 + `reports/PWP00_REPORT.md`)
- 변경·영향 목록 / 요구 ID별 테스트 결과 / negative fixtures 실패 확인 / 미실행 사유
문서만 만들었다면 완료로 표시하지 않는다.
