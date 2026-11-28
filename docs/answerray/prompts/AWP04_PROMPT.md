# AWP04 작업 지시 · 처방 실행물과 배포 확인

`kplacelab` 저장소에서 `AGENTS.md`, `docs/answerray/AGENTS_addendum.md`, `spec/05` · `07`, `spec/fixtures/artifacts`, `lib/maps/core/copy-lint.ts` · `as-of.ts`, `workpacks/AWP04.md` 를 읽고 **계획을 제시한 뒤 승인을 기다린다.**

구속: ARAY-INV-06 · 07 · 08, 개념서 MAPS-INV-10 · 14, ADR-0027.

범위: 정본 밖 숫자 검사, P2 robots.txt 수정안, P4 정의 목록 + JSON-LD, 개입 기록, 재수집으로 배포 확인, 워크스페이스의 실행물 카드.

순서: 실행물 사례(통과 1 · 거절 2)와 미확인 정본·위험 가중 제외 테스트 먼저 → 검사기 → 생성기 → 개입 기록과 확인 → 화면.

기준: 생성 → 정본 밖 숫자 검사 → `lintMapsCopy` → 해시의 순서에서 하나라도 실패하면 실행물을 내지 않는다. 값은 `value_raw` 그대로 쓴다. LLM 을 부르지 않는다.

게이트: G-A4.

금지: 정본에 없는 값, 값의 다듬기·요약·환산, 학습용 수집기 설정의 권고, llms.txt 생성, 효과를 약속하는 문장, 고객 사이트에 대한 쓰기, 간극 작업의 자동 종료.

보고: spec/07 의 보고 양식.
