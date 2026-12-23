# FPWP04 · 사전 등록, 묶음 원장, 다시 측정

- 상태: `planned` · 선행: ADR-0043 채택, personalab이 채운 HP1~HP10 문턱
- 요구사항: FR-FP-07~09 · 시험: TC-FP-10~12
- 범위: HP1~HP10을 사전 등록 표에 올리고 해시 발급. 묶음 쓰기 공통부(머리 필드, 내용 해시, `validate_bundles.py` 호출)와 내보내기 원장. 페이지 수정 뒤 다시 측정한 프로필을 새 `object_version`으로 내보내기.
- 볼 파일(확인 뒤 보정): 사전 등록 API와 표(ADR-0030·0032), `lib/kplacelab2/remeasurement.ts`, `exports.ts`
- 관문: G-FP4
- 금지: 수집 시작 뒤 등록, 등록 내용 수정, 원장에 받는 쪽 식별자 저장
- 되돌리기: 등록은 되돌리지 않는다(새 등록으로 정정). 내보내기는 기능 플래그
