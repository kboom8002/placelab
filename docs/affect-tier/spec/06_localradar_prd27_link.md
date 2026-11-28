# 06 · 로컬레이다 × 골목 정동 지도(PRD-27) 연결

## 1. 연결점
| 로컬레이다 | PRD-27 | 공유 방식 |
|---|---|---|
| `kbl_local_cohorts`(상권 코호트) | 골목 단위 | 코호트에 `alley_ref`·`alley_segments`(구간 ID·좌표 릴리스 URI) |
| `kbl_local_shops` | 점포 좌표 | `vibespec_ref`(레지스트리 URI, L2만) |
| `kbl_local_discovery_probes`(탐색 질의) | 느낌 질의 Tier | 기존 탐색 질의 중 느낌 어휘 포함 질의를 정동 프로브로 **표시**(`tier='affect'`) |
| `kbl_local_discovery_mentions` | 정동 일치 판정 | 멘션별 `affect_verdict` |
| `kbl_local_fact_results` | — | 사실 판정과 **합산하지 않음** |

## 2. 방화벽
ADR-0025 그대로: 공익 측정 테이블과 상호 참조 금지, 불변식 테스트에 정동 열 포함. 지자체 본청 직접 영업 금지, 스폰서(재단·공기업)는 공시 조건.

## 3. 골목 KPI(PRD-27 §KPI)의 외부 지표
- "방문자 적합도"의 외부 근거 = 느낌 질의에서 해당 골목·점포가 1~5단을 통과하는 비율(밴드).
- 지자체·상인회 리포트에는 순위·등급 없음, 코호트 안 가나다순.

## 4. 첫 PoC 후보
서귀포(사계·동문) 또는 강남 코호트 중 PRD-27 구간 실측이 먼저 되는 곳. 실측(PRD-14) 없는 골목은 `unmeasurable`로 분모만.
