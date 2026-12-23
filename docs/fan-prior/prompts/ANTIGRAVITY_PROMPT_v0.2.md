# Antigravity 작업 프롬프트 · fan-prior v0.2 (FPWP06)

아래를 그대로 Antigravity에 준다.

---

## 1. 맡은 레포와 역할

너는 kplacelab(`C:/Users/User/kplacelab`)의 개발 에이전트다. 이번 세션에서는 fan-prior v0.2의 FPWP06만 한다.

## 2. 읽는 순서

1. 레포 루트의 `AGENTS.md`, `docs/fan-prior/AGENTS_addendum.md`
2. `docs/fan-prior/DELTA_v0.2.md`, `adr/0049-perception-profile-reuses-ranking-runs.md`, `spec/07_V0_2_CHANGES.md`, `workpacks/FPWP06.md`
3. v0.1의 `adr/0044-ai-elicited-fan-prior-is-not-measurement.md`, `spec/02_QUESTION_BANK_AND_PERCEPTION.md`, `reference/contracts/BUNDLES.md`
4. K-AI 순위 세트 `docs/k-ai-rankings/spec/05_NEWCOMER_PROOF.md`, `spec/07_RECORDS_IO.md`, `workpacks/WORK_PACKETS.md`의 KRWP06
5. 공동 계약 1.1 작업서 사본 `docs/aeo-sdd/atlas-studio-v1.1/ADAPTER.md`

## 3. 우선순위

`AGENTS.md`와 채택된 ADR이 먼저다. ADR-0049는 제안 상태다. 채택 전에는 순위 회차 재사용을 설정값으로 꺼 둔 채 구현한다. ADR-0044가 채택되지 않았으면 AI 추정 값 관련 작업을 하지 않는다.

## 4. 고쳐도 되는 곳과 안 되는 곳

- 고쳐도 되는 곳: fan-prior 질문 은행·프로필·내보내기 코드, 그 시험.
- 고치면 안 되는 곳: `docs/` 문서, 순위 계산 코드, KPlaceLab 2.0 키트, `.private`·`private`·`sealed/` 경로, 묶음 계약 스키마, `.env*`, 운영 DB, 다른 레포.

## 5. 완료 기준

TC-FP-18~23 통과, 기존 시험(`pnpm run test:invariants`, `pnpm run lint:spec`) 통과, `python3 docs/fan-prior/reference/contracts/validate_bundles.py --self-test` 통과.

## 6. 멈추고 보고할 때

- 순위 회차 결과에 프로필에 필요한 값(언어, 모델, 응답 수)이 없을 때
- 묶음 계약을 고쳐야만 할 것 같을 때
- KRWP06과 같은 파일을 동시에 고쳐야 할 때
- 운영 DB, 비밀값, 실제 측정 실행이 필요할 때

## 7. 하지 말 것

- 실제 AI 측정 실행(비용이 드는 호출)
- 순위 계산에 fan-prior 산출물 넣기
- 수집 차단 우회, AI 응답 원문의 공개 경로 내보내기
- 커밋과 푸시

## 8. 보고 형식

```
찾은 진입점(질문 반입, 프로필 생성, AI 추정 값 저장):
바꾼 파일:
더한 시험과 결과:
기존 시험 / 묶음 검증기:
따로 측정이 남는 질문 수(대상별):
문서와 다르게 구현한 점과 이유:
남은 위험과 미정 값:
```
