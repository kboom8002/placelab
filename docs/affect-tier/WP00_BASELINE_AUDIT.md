# WP00 · 기준선 실사 (AS-IS)

상태: 문서 실사 완료 (2026-11-06, 저장소 파일 기준) · DB 실측 미실행

## 1. 이미 있는 측정기 (재사용)
| 자산 | 위치 | 정동 Tier에서의 쓰임 |
|---|---|---|
| 불변식 INV-1~7 | `AGENTS.md` | 그대로 적용 |
| 출처 4단 판정, `robots_verdict`, `judged_by=rule` | measurement-spec `schema/verdict.schema.json`, `spec_verdicts` | 5단(정동 일치) 추가 자리 |
| 규격 저장소 구조(schema·codes·fixtures·policy·tools·sealed) | `docs/measurement-spec` | 같은 구조로 `spec/` 작성 |
| 금지 키·금지 표현 린트 | `policy/forbidden_keys.json`, `banned_terms.json`, `tools/validate.py` | `validate_affect.py`가 재사용 |
| K-Brand Lab: `kb_probe_sets/probes/measurement_runs/slots/attempts/answer_assessments/interventions/outcome_events/report_snapshots/canonical_revisions` | `20260910000021` | 정동 모듈의 그릇 |
| 로컬레이다 `kbl_local_cohorts/shops/canonical_facts/discovery_probes/mentions/fact_results`, 방화벽(ADR-0025) | `20261017000003` | 골목 정동 측정 파트너 |
| 사전 등록·통지·인용 `…013`, 정정 `…012` | migrations | 공유 레지스트리 자리 |
| 가시성 분석 `lib/aeo/{sov-analyzer, scorer, verification-scorer, diamond-analyzer}` | `lib/aeo` | 정동 Tier 인용 집계 |

## 2. 공백
| 공백 | 영향 | 조치 |
|---|---|---|
| 정동 묘사의 맞고 틀림을 판정할 기준 진실 없음 | 느낌 질의(로컬레이다 예시 "조용한 독채 숙소"가 이미 이 유형) 측정 불가 | ADR-0028, spec 01·02 |
| 정본에 정동 좌표 유형 없음 | 브랜드 L1 자기선언 vs L2 격차를 정정 절차에 올릴 수 없음 | ADR-0029 |
| 사전 등록이 공공 측정용으로만 쓰임 | AEM 실험의 등록처 분산 | ADR-0030 |
| 어휘→축 변환표 없음 | 규칙 판정 불가 | `data/codes/affect_lexicon.*.json` v0.1 |

## 3. 실측 항목 (PWP00, 읽기 전용)
| 항목 | 기록 |
|---|---|
| `kb_questions` 중 느낌 어휘 포함 비율(어휘표 v0.1 기준, 사전 등록 전 **내부용**) | `[미실행]` |
| `kbl_local_discovery_probes` 문구 중 느낌 어휘 포함 비율 | `[미실행]` |
| `kb_canonical_revisions.fact_type` 분포 | `[미실행]` |
| prereg 테이블 열 목록·현재 등록 수 | `[미실행]` |
| `kb_answer_assessments.judged_by` 분포(모두 rule인지) | `[미실행]` |

## 4. 공백 → 요구
AP-001(대상 층 한정) · AP-002(판정 규칙·judged_by) · AP-003(어휘표 공개·임계 sealed) · AP-010(정본 vibespec) · AP-020(prereg 확장) · AP-030(프로브 200) · AP-040(모듈·납품) · AP-050(로컬레이다 연결).
