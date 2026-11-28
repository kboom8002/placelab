# ADR-0030 · 사전 등록 레지스트리를 AEM-Vibe OS 실험과 공유한다

- **상태**: 제안 (2026-11-06)
- **일자**: 2026-11-06
- **관련 문서**: [`ADR-0009`](../../adr/0009-preregistration.md), `20260905000013_create_notifications_citations_prereg.sql`, AEM 백서 5.0 15장(검증 프로그램), C-0 `PageNumeric.schema.json`

## 맥락
AEM 체계는 모든 성과 수치를 "사전 등록 실험 결과만" 쓰도록 계약(`PageNumeric.outcome_stat.preregistered_experiment`)으로 강제하지만, 등록처가 문서에만 있다. kplacelab은 ADR-0009로 사전 등록을 운영한다.

## 결정
1. kplacelab prereg 테이블을 **공유 레지스트리**로 쓴다. AEM 실험(H0~H5, H2-B2L, H3-B2L, H-F1~4, H-S/K/C/G, H-P1~4)을 여기에 등록한다.
2. 확장 열: `hypothesis_id`(AEM 식별자), `owner_system`(`jeongdap|kbrandlab|localradar|aem-b2l|aem-vbti|aem-vf|aem-core`), `axis_schema_version`, `pap_hash`, `frozen_at`. 동결 후 가설·1차 지표·분석 계획 변경은 거부한다.
3. `PageNumeric.preregistered_experiment`의 참조 URI는 이 레지스트리의 공개 ID다.
4. 공개 규율은 정답노트와 같다: 결과는 통과·실패 무관 게재, 측정 대상이 실명 브랜드·POI면 통지·설명 게재권 절차를 거친다(공공기관 통지 생략 ADR-0016은 자체 사업 측정에만 해당하므로 여기엔 적용하지 않음 — 확인 필요).
5. 레지스트리에는 **사람 데이터·원문**이 들어가지 않는다. 등록 메타데이터만.

## 결과
- 하나의 근거 대장. AEM 세 저장소(book-to-life·vbti·vibe-fortune)의 PAP는 hash만 여기에 둔다.
- 공개 열람 페이지(기존 prereg 공개 경로)에 `owner_system` 필터.

## 대안과 기각
- *AEM 별도 레지스트리*: 근거 대장 분산, 서로 다른 공개 규율. 기각.

## 되돌리기
확장 열 보존, AEM 행에 `owner_system` 필터로 분리 가능.
