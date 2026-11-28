# PWP05 · 공유 사전 등록 API·해소(ADR-0032)

- 상태: `planned` · 선행: PWP04 게이트
- 범위: `POST /v1/prereg`, 동결 트리거, `supersede`, `POST .../resolutions`(aggregateOnly·식별자 거절), 공개 열람, 웹훅 `resolution.recorded`.
- 게이트: G-P5 (spec/05)
- 금지: 요청자 식별자의 도메인 유입, 점수·순위·등급·총점 산출, 인과 단정 문장, 공공기관 층 노출, 편집 결정의 API 변경
- 되돌리기: 마이그레이션 down, 피처 플래그
