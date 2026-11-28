# ADR-0029 · 정본 유형에 `vibespec`(정동 좌표 분포, L2 이상)을 추가한다

- **상태**: 제안 (2026-11-06)
- **일자**: 2026-11-06
- **관련 문서**: K-Brand Lab PRD v3 §6(정본) INV-04·05·10, [`ADR-0014`](../../adr/0014-questions-from-facts.md), [`ADR-0028`](./0028-affect-tier.md), AEM C-0 `VibeVector.schema.json`, PRD-0 레지스트리

## 맥락
정동 일치 판정은 대상의 **기준 좌표**가 정본으로 있어야 가능하다. 지금 정본은 사실·이미지·텍스트·주장만 담는다.

## 결정
1. `fact_type`에 `vibespec`을 추가한다. 값은 C-0 `VibeVector`(12축 `{mean,sd,n}`, `axisSchemaVersion`, `conformanceLevel`) 그대로 담고 `measurementRef`(AEM 레지스트리 릴리스 URI)를 필수로 한다.
2. **L1(자기선언·설계값)은 정본이 될 수 없다.** 브랜드가 "힐링 공간"이라고 선언한 값은 `claim`(주장)으로만 들어오고, 측정(L2)·제3자 검증(L3)된 분포만 `vibespec` 정본이 된다. INV-05(가시성과 판정 품질 분리)·INV-04(정본은 근거를 관리)와 같은 선이다.
3. 선언(L1 주장)과 정본(L2)의 격차는 **정정 절차**(통지·설명 게재권)의 대상이다. 격차 수치는 밴드로만 공개한다.
4. 질문 생성(ADR-0014 "질문은 정본에서")에 정동 정본을 포함한다 — "이 카페는 조용한가?"가 아니라 "조용한 카페를 찾는 질문에 이 카페가 어떻게 묘사되는가"로 프로브를 만든다.
5. 권리·공개 범위는 INV-10을 따른다. 고객 비공개 측정은 동의 없이 공개 정본이 되지 않는다.

## 결과
- `kb_canonical_revisions`에 `vibespec` 행이 생기고, 로컬레이다 `kbl_local_canonical_facts`에 `vibespec_ref`가 생긴다(초안 `db/`).
- AEM 레지스트리와의 동기: pull만(kplacelab이 AEM에 push하지 않음). 버전은 `axisSchemaVersion`으로 고정.

## 대안과 기각
- *L1도 정본으로 받되 표시만 구분*: 자기선언이 판정 기준이 되는 순간 측정이 아니라 홍보가 된다. 기각.

## 되돌리기
`fact_type` 값 비활성, 행 보존.
