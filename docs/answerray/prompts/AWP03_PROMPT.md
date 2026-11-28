# AWP03 작업 지시 · 진단 결합 — 3값과 관측 우선 (ADR-0036)

`kplacelab` 저장소에서 `AGENTS.md`, `docs/answerray/AGENTS_addendum.md`, `adr/0036`, `spec/04` · `07`, `spec/copy/ui_copy.ko.json`, `lib/maps/core/cause-diagnosis.ts` · `gap-engine.ts` · `types.ts` · `index.ts`, `tests/invariants/maps-invariants.test.ts`, `workpacks/AWP03.md` 를 읽고 **계획을 제시한 뒤 승인을 기다린다.**

계획에 반드시 넣을 것: 저장소에서 `diagnoseCause6Stage` 와 `CauseSignalInput` 을 쓰는 곳 전부의 목록, 그중 "2단계 거짓 + 3단계 참" 조합을 넣는 곳이 있는지.

구속: `AGENTS.md` INV-2 · 3 · 12 · 14, ARAY-INV-01 · 05 · 07 · 08, ADR-0026 · 0027.

범위: 코어의 원인 진단을 3값으로 넓힘, 신호 → 원인 신호 변환기, 신호 조회 API(구성원 확인), 워크스페이스의 진단 근거·신호 카드.

순서: 사례 11건의 `cause_signal` · `diagnosis` 대조 테스트 먼저 → 코어 변경 → 변환기 → API → 화면.

기준: 불리언만 넣었을 때 MG-1 ~ MG-8 이 그대로 통과한다. 기존 테스트 파일은 고치지 않는 것이 기본이다. 고쳐야 하면 멈추고 사유를 보고한다.

게이트: G-A3.

금지: 진단 단계 값의 종류와 처방 대응 변경, 합산 값·색 서열, 문장을 코드에 직접 쓰기(문구는 `ui_copy.ko.json` 에서), 결제 상태 조회, 코어에서 `lib/maps/signals` · `lib/maps/billing` 가져오기, `tenantId` 를 검사 없이 쓰기.

보고: spec/07 의 보고 양식.
