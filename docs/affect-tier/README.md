# kplacelab affect-tier 문서 세트

정동 질의 프로브 Tier · 정동 일치 규칙 판정(「AI 정동 격차」) · vibespec 정본 · 공유 사전 등록 레지스트리. **[00_START_HERE.md](00_START_HERE.md)부터 읽는다.** 작업은 [WORK_ORDER.md](WORK_ORDER.md).

이상은 (㈜디지털미디어네트워크 대표) · v0.1 · 2026-11-06

| 영역 | 파일 |
|---|---|
| 시작 · 실사 · 지시 | [00_START_HERE](00_START_HERE.md) · [WP00](WP00_BASELINE_AUDIT.md) · [WORK_ORDER](WORK_ORDER.md) · [AGENTS_addendum](AGENTS_addendum.md) |
| 결정(제안) | [ADR-0028 정동 Tier](adr/0028-affect-tier.md) · [ADR-0029 vibespec 정본](adr/0029-vibespec-canonical-fact.md) · [ADR-0030 공유 사전 등록](adr/0030-shared-preregistration-registry.md) |
| 규격 | [01 정동 Tier](spec/01_affect_tier_spec.md) · [02 판정 규칙](spec/02_verdict_rules.md) · [03 프로브 세트](spec/03_probe_sets.md) · [04 사전 등록 확장](spec/04_prereg_extension.md) · [05 K-Brand Lab 모듈](spec/05_kbrandlab_affect_module.md) · [06 로컬레이다×PRD-27](spec/06_localradar_prd27_link.md) · [07 테스트·게이트](spec/07_tests_gates.md) |
| 기계 규격 | [spec/schema/](spec/schema/) 5종 · [spec/data/codes/](spec/data/codes/) 어휘표 한·영 v0.1, 판정 코드 · [spec/fixtures/](spec/fixtures/) · [spec/tools/validate_affect.py](spec/tools/validate_affect.py) |
| DB | [db/](db/) 초안 · 대응표 |
| 작업 | [workpacks/ PWP00~03](workpacks/) · [prompts/](prompts/) · [요구 AP-001~](traceability/affect_requirements.csv) |
| 참고(복사본) | [reference/](reference/) |

## 검증
```bash
python3 docs/affect-tier/spec/tools/validate_affect.py   # 스키마 · 표본 · 금지 키 · 금지 표현 (저장소 policy 파일 재사용)
```

## 이 세트가 하지 않은 것
코드 · 마이그레이션 실행 · 프로브 실행 · 공표 · DB 실측(WP00 §3 `[미실행]`)은 하지 않았다. 어휘표 v0.1은 **초안**이며 H-P4 전에는 승격되지 않는다. 산식·임계는 어디에도 적지 않았다. 모든 수치는 설계 가정이다.
