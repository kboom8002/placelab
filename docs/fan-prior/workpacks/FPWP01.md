# FPWP01 · 질문 은행과 AI 인식 프로필 내보내기

- 상태: `planned` · 선행: ADR-0043 채택
- 요구사항: FR-FP-01~03 · 시험: TC-FP-01~05·13·14
- 범위: D-MOMENT 팬 질문 묶음 반입과 검증(가명 키·금지 키 거부), 질문 합치기와 건수 더하기, 질문 은행 표. K-STAR 수직 측정 결과에서 대상 × 언어 × 모델별 프로필 조립(실측·안정성 통과분만, 판정 건수와 분모, 속성 키). `question_ai_perception` 묶음 쓰기(`ai_fan_prior`는 빈 배열).
- 볼 파일(확인 뒤 보정): `lib/kplacelab2/verticals/star.ts`, `stats-engine.ts`, `exports.ts`, `origin-guard.ts`, `language-registry.ts`
- 관문: G-FP1
- 금지: 순위·점유율·응답 원문, 미성년 아티스트 개인 속성, 공공 측정 층 접근
- 되돌리기: 기능 플래그, 마이그레이션 down
