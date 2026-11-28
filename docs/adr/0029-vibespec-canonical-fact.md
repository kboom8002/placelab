# ADR-0029 · 정본 유형에 `vibespec`(정동 좌표 분포, L2 이상)을 추가한다

- **상태**: 채택
- **일자**: 2026-11-28 (제안 2026-11-06)
- **관련 문서**: [`ADR-0014`](./0014-questions-from-facts.md), [`ADR-0028`](./0028-affect-tier.md), `docs/PRD.md` FR-123

## 맥락
정동 일치 판정은 대상의 기준 좌표가 확인된 정본으로 존재해야 성립한다. 자기선언(L1)을 기준 정본으로 허용하면 측정이 아니라 홍보 문구 대조로 전락한다.

## 결정
1. K-Brand Lab 정본 리비전(`kb_canonical_revisions`)의 `fact_type`에 `vibespec`을 추가한다. 값은 `VibeVector`(12축 `{mean, sd, n}`, `axisSchemaVersion`, `conformanceLevel`)와 `measurement_ref`를 필수로 포함한다.
2. **L1(자기선언·설계값)은 정본이 될 수 없다.** `conformanceLevel`이 `L2` 또는 `L3`이고 `measurement_ref`가 있는 분포만 DB 트리거(`kb_vibespec_l2_only`)와 애플리케이션 검증기를 통과해 `vibespec` 정본이 된다. 브랜드 자기선언은 `claim`으로만 취급한다.
3. 로컬레이다 매장(`kbl_local_shops`)에도 선택적 `vibespec_ref` 연결을 허용하되 공익 테이블(`units`) 참조는 두지 않는다.

## 근거
- 자기선언을 정본으로 삼는 순간 정동 판정이 광고 카피 복창 검사로 변질된다.

## 결과
- `kb_canonical_revisions`에 L2/L3 강제 트리거가 적용되고 `vibespec_ref`가 없는 대상의 정동 판정은 자동으로 `unmeasurable`이 된다.

## 되돌리는 조건
- `fact_type = 'vibespec'` 신규 등록을 비활성화하되 기존 리비전 이력은 보존한다.
