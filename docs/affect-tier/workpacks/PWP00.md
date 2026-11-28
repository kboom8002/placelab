# PWP00 · ADR 채택 · 계약·어휘표 v0.1 · prereg 확장 · 린트

상태: planned · 선행: 없음

## 구현 목표
ADR 채택 · 계약·어휘표 v0.1 · prereg 확장 · 린트

## 기준 문서
adr/0028~0030 · spec/01·02·04 · spec/schema · db/

## 범위 밖
프로브 실행 · 공표

## 요구사항 · 인수
|ID|우선|요구|통과 조건|증거|
|---|---|---|---|---|
|AP-001|P0|대상 층 한정|public_unit 프로브 거부(스키마·check)|T-P1|
|AP-002|P0|judged_by=rule|llm 판정 거부|T-P2|
|AP-003|P0|어휘표 공개·임계 sealed|저장소에 임계 0건|린트|
|AP-010|P0|정본 vibespec L2만|L1 거부 트리거|T-P7|
|AP-020|P0|prereg 확장·동결 거부|frozen 후 변경 거부|T-P6|
|AP-004|P1|WP00 §3 실측|5항목 기록|덤프|
|AP-005|P0|금지 키·표현 린트|validate_affect.py 0 오류|T-P8|

## 완료 증거
- 변경 파일 · 마이그레이션 · 규격 영향 목록
- 요구 ID별 테스트 명령 · 환경 · 커밋 · 결과
- 거부 사례 결과(negative fixtures)
- 미실행 · 차단 사유와 다음 조건

문서만 만들었다면 완료로 표시하지 않는다.
