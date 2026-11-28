# AWP05 작업 지시 · 가설 등록, Proof 연결, 무료 점검 입구

`kplacelab` 저장소에서 `AGENTS.md`, `docs/EVIDENCE.md`, `docs/answerray/AGENTS_addendum.md`, `spec/06` · `07`, `patches/EVIDENCE_C14_addition.md`, `lib/maps/core/effect.ts`, `app/api/studio/free-check/route.ts`, `workpacks/AWP05.md` 를 읽고 **계획을 제시한 뒤 승인을 기다린다.**

계획에 반드시 넣을 것: 저장소의 기존 사전 등록 문서 위치와 형식, 무료 점검의 요청자당 하루 한도 제안값.

구속: `AGENTS.md` INV-11 · 12 · 17, ARAY-INV-01 · 03 · 07 · 08, 개념서 §11.7.

범위: C-14 등록과 사전 등록 문서, 배포 확인된 속성을 `estimateMapsEffect` 의 입력으로 조립, `/studio` 무료 점검을 요청자 도메인의 렌즈 1 결과로 교체.

순서: 대장 등록 → 무료 점검의 테스트(탈락 시 요청 0건, 응답 키 검사) → 무료 점검 구현 → Proof 연결.

기준: 무료 점검의 응답에는 요청자 도메인의 신호와 한계 문구만 있다. 다른 테넌트의 수치, 고유 주소, 합산 값, 진단 단계가 없다.

게이트: G-A5.

금지: C-14 의 상태를 넘어서는 문장, 결과의 저장 주소·공유 주소, 결과를 영업 연락의 근거로 쓰기, 결과를 본 뒤 반증 조건 바꾸기, 요청자가 입력하지 않은 도메인 수집.

보고: spec/07 의 보고 양식.
