# 05 · 테스트·게이트

| 게이트 | 검사 |
|---|---|
| G-P4 | ProbeRequest 반례(public_unit·점수 요청) 거절, 결과에 금지 키 0, `unmeasurable` 경로 |
| G-P5 | prereg 동결 뒤 수정 거부(트리거), 해소에 식별자 포함 시 거절, 웹훅 서명 |
| G-P6 | 전후 시계열에 인과 금지어 0(린트), 정정 상태 전이, 도메인 테이블에 테넌트 0(Semgrep) |
공통: `python3 spec/tools/validate_gap.py` 0 오류, 저장소 `tools/validate.py` 금지 정책 공유, 방화벽 불변식 테스트에 `svc_*` 포함.
