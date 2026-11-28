# PWP04 · 프로브 API·요청 로그·방화벽(ADR-0031)

- 상태: `planned` · 선행: PWP00~03(affect-tier) 게이트
- 범위: `POST/GET /v1/probes`, `svc_requests`(30일), affect-tier 프로브 셋 호출, 결과 조립(4값·밴드·분모), 웹훅 `probe.completed`, `target_type` enum 유지.
- 게이트: G-P4 (spec/05)
- 금지: 요청자 식별자의 도메인 유입, 점수·순위·등급·총점 산출, 인과 단정 문장, 공공기관 층 노출, 편집 결정의 API 변경
- 되돌리기: 마이그레이션 down, 피처 플래그
