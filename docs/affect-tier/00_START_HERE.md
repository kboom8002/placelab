# affect-tier · 시작하기

kplacelab(모두의 정답노트 · K-Brand Lab · 로컬레이다)에 **정동 질의 프로브 Tier**와 **정동 일치 규칙 판정**을 더하고, AEM-Vibe OS의 사전 등록처·정본(vibespec)·L3 검증을 kplacelab에 두는 문서 세트다.

- 작성: 이상은 (㈜디지털미디어네트워크 대표) · 2026-11-06 · v0.1
- 넣을 위치: `kplacelab/docs/affect-tier/` — 기존 `AGENTS.md`, `docs/adr`, `docs/measurement-spec`, `K_Brand_Lab_PRD_v3_KO.md`를 **덮어쓰지 않는다.** ADR 세 편은 `docs/adr/0028~0030`으로 옮겨 넣을 **제안본**이며, 채택 전까지 여기 둔다.
- 코드·마이그레이션 실행·공표·수집을 포함하지 않는다. 모든 작업팩은 `planned`다.

## 1. 가장 먼저 할 일
**PWP00의 첫 항목부터 한다.** 정동 Tier는 **측정 대상 층을 먼저 정하지 않으면** 정답노트의 경계(장소 브랜드·역량을 재지 않음, 규격 저장소 §0)를 침범한다.
1. [ADR-0028 제안](adr/0028-affect-tier.md)의 "측정 대상 층 = K-Brand Lab·로컬레이다만" 결정을 채택 여부로 확인한다.
2. `spec/schema/*.json`·`spec/data/codes/*.json`을 `python3 spec/tools/validate_affect.py`로 검증한다(저장소의 `policy/forbidden_keys.json`·`banned_terms.json`을 그대로 읽는다).
3. 어휘표 v0.1(한·영)을 공개 **변환표**로 두되, 일치 판정의 임계는 `sealed/`에 둔다(산식 비공개 정책 유지).
4. H-P3(느낌 질의 비율) 사전 등록 전에는 어떤 수치도 밖에 내지 않는다.

## 2. 읽는 순서
| 순서 | 문서 | 왜 |
|---|---|---|
| 1 | [WP00 기준선 실사](WP00_BASELINE_AUDIT.md) | 기존 측정기와 정동 공백 |
| 2 | [ADR-0028](adr/0028-affect-tier.md) · [0029](adr/0029-vibespec-canonical-fact.md) · [0030](adr/0030-shared-preregistration-registry.md) | 되돌리기 어려운 결정 |
| 3 | [01 정동 Tier 규격](spec/01_affect_tier_spec.md) · [02 판정 규칙](spec/02_verdict_rules.md) | 무엇을 관측하고 무엇을 만들지 않는가 |
| 4 | [03 프로브 세트](spec/03_probe_sets.md) · [04 사전 등록 확장](spec/04_prereg_extension.md) | 운영 |
| 5 | [05 K-Brand Lab 정동 모듈](spec/05_kbrandlab_affect_module.md) · [06 로컬레이다×PRD-27](spec/06_localradar_prd27_link.md) | 사업 연결 |
| 6 | [07 테스트·게이트](spec/07_tests_gates.md) → [WORK_ORDER](WORK_ORDER.md) → [workpacks/](workpacks/) → [prompts/](prompts/) | 작업 |

## 3. 첫 범위
| 단계 | 작업팩 | 산출 |
|---|---|---|
| M0 | PWP00 | ADR 채택, 계약·어휘표 v0.1, prereg 확장, 린트 통과 |
| M1 | PWP01 | H-P3 분석(시장 수치, 사전 등록 후), 정동 프로브 200 등록, 5단 판정 스테이징 |
| M2 | PWP02 | H-P2 베이스라인 50항목, 첫 「AI 정동 격차」 밴드 공표(통지·정정 절차 후) |
| M3 | PWP03 | K-Brand Lab 정동 모듈 첫 유료 프로젝트, 로컬레이다×PRD-27 PoC |

## 4. 하지 말 것
- 정답노트 공공기관 층(`units`·`probe_*`·`observe_*`)에 정동 프로브·판정을 붙이지 않는다(ADR-0025 방화벽 그대로).
- 판정에 언어 모형을 쓰지 않는다. 어구 **추출**까지만. `judged_by`는 `rule`만.
- 정동 격차를 순위·등급·총점으로 만들지 않는다. 밴드·상태만. 금지 키(`score`·`rank`·`grade`·`weight`…) 사용 금지.
- 어휘표 매핑은 공개하되, 일치 임계·강도 가중은 저장소에 적지 않는다(`sealed/`).
- 사람(소비자) 좌표·상태를 수집·저장하지 않는다. 대상은 브랜드·상품·POI·골목·콘텍츠다.
- `method_version`·`axisSchemaVersion`이 다른 관측을 비교하지 않는다.

## 5. 결정 대기
| 번호 | 결정 | 기본값 |
|---|---|---|
| D-P1 | 정동 측정 대상 층 | K-Brand Lab·로컬레이다만 |
| D-P2 | 어휘표 공개 범위 | 매핑표 공개, 임계 sealed |
| D-P3 | AEM PRD-8 측정 위임 | 전면 위임 |
| D-P4 | 프레임 명칭 | 「AI 정동 격차」 고정 |
| D-P5 | 첫 공표 순서 | H-P3 → H-P2 |

## 6. 구성
```
affect-tier/
├─ 00_START_HERE.md · README.md · WORK_ORDER.md · WP00_BASELINE_AUDIT.md · AGENTS_addendum.md
├─ adr/0028~0030 (제안)
├─ spec/01~07 · spec/schema/ · spec/data/codes/ · spec/fixtures/ · spec/tools/validate_affect.py
├─ db/ 마이그레이션 초안 · 대응표
├─ workpacks/PWP00~03 · prompts/
├─ traceability/ 요구 AP-001~
└─ reference/ 결합 계획 v1.0 · C-0 1-pager · PRD-8 · PRD-27
```
