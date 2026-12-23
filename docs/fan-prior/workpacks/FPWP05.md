# FPWP05 · 언어별 표기 목록과 응용 가설 등록

- 상태: `planned` · 선행: G-FP1, personalab이 채운 HP11~HP13 문턱
- 요구사항: FR-FP-10·11 · 시험: TC-FP-15~17 · 명세: `spec/06_APPLICATIONS.md`
- 범위: AI 답에서 대상 이름·팬덤 이름·용어의 언어별 표기를 뽑아 `question_ai_perception` 묶음의 `surface_forms`에 싣는다. HP11~HP13을 사전 등록 표에 올리고 해시를 낸다.
- 볼 파일(확인 뒤 보정): `lib/kplacelab2/verticals/star.ts`, `language-registry.ts`, `exports.ts`, 사전 등록 API와 표
- 관문: G-FP5
- 금지: 문장 싣기, 표기에 순위·점유율 매기기, 개인의 별명·사생활 표현 싣기, 초안의 생성과 평가, 수집 시작 뒤 등록
- 되돌리기: 내보내기는 기능 플래그. 등록은 되돌리지 않는다(새 등록으로 정정)
