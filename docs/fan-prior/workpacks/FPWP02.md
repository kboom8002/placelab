# FPWP02 · AI가 추정한 팬 값

- 상태: `planned` · 선행: G-FP1, ADR-0044 채택, personalab의 집단 설명 파일과 문항
- 요구사항: FR-FP-04·05 · 시험: TC-FP-06~08
- 범위: 실행 종류 `elicitation`과 전용 표. 54문장 한 요청, 구조화된 답 검증, 계열 2개 이상 × 30회, 문구 변형 3종. 세 흔들림과 `spread` 계산. `ai_fan_prior` 칸 채우기. 비용 예약과 상한.
- 볼 파일(확인 뒤 보정): `lib/kplacelab2/execution-engine.ts`, `provider-registry.ts`, `origin-guard.ts`, `ops-governance.ts`
- 관문: G-FP2
- 금지: 정밀 측정 표·집계와의 조인, 실측 경로 혼입, 실제 스타 이름과 민감 특성 문장, "팬 조사"라는 이름
- 되돌리기: 실행 종류 비활성, 전용 표 down
