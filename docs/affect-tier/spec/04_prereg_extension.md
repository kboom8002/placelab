# 04 · 사전 등록 레지스트리 확장 (ADR-0030)

## 확장 열
`hypothesis_id` · `owner_system` · `axis_schema_version` · `pap_hash` · `frozen_at` · `pap_uri`(PAP 문서 위치; 본문은 각 저장소) · `primary_outcome`(텍스트) · `status(draft|frozen|collecting|reported)`.

## 등록 절차
1. 각 소유 저장소가 PAP(D07 양식)를 완성 → hash 계산.
2. 레지스트리에 등록(draft) → 검토(독립 검토자, INV-06) → `frozen`.
3. 동결 후 가설·1차 지표·분석 변경 거부(DB check + API).
4. 수집 → 보고(`reported`, 결과 URI). 통과·실패 무관 게재.
5. 실명 브랜드·POI 대상이면 통지·설명 게재권 절차 선행.

## 첫 등록 대상
| ID | 소유 | 1차 지표 |
|---|---|---|
| H-P3 느낌 질의 비율 | kbrandlab | 비율(언어·도메인), 코더 κ |
| H-P2 AI 정동 묘사 정확도 베이스라인 | kbrandlab | match율(분모 공개) |
| H-P1 VibeSpec 발행 전후 | kbrandlab | 1~5단 통과율 전후(전후만) |
| H-P4 어휘표 사람 일치 | kbrandlab | 매핑 일치율 |
| H0 통합·H2-B2L·H1-text | aem-vbti | VBTI M4 D07 |
| H3-B2L | aem-b2l | 저널 완료율 |
| H-F1~F4 | aem-vf | VF 05 |

## 공개
기존 prereg 공개 경로에 `owner_system` 필터. 사람 데이터·원문 없음.
