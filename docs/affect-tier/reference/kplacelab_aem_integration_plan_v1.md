# kplacelab × AEM-Vibe OS 결합 방안 v1.0
<!-- lint:allow-banned -->
## 가치 극대화·과학화·정합화 계획

* **작성일:** 2026-11-06 · **작성:** ㈜디지털미디어네트워크 · **상태:** 검토용 초안(계획만, 코드·DB 변경 없음)
* **입력:** `kplacelab` 저장소(모두의 정답노트 AGENTS.md INV-1~7, K-Brand Lab PRD v3, measurement-spec 규격 저장소, `lib/aeo/*`, `kb_*`·`kbl_local_*`·`spec_*` 마이그레이션), 백서 5.0, C-0, PRD-8/12/11/27, 4대 분야 응용 도출 문서, B2L·VBTI·VF 결합 계획
* **관계:** 마스터 인덱스 §2.2에 "7. kplacelab 결합 계획"으로 추가. PRD-8(AEO-Vibe 발행)의 **측정 부분을 이 문서가 kplacelab에 위임**한다.

---

## 0. 한 장 요약

AEM 체계의 모든 PRD는 마지막 열(④ 발행·유입)에서 "VibeSpec을 발행하면 AI 검색 가시성이 오른다"를 **측정해야** 한다고 적어 두었지만, 측정기는 PRD-8에 200개 프롬프트군 설계로만 있다. kplacelab에는 그 측정기가 **이미 운영 수준으로** 있다: 프로브 세트 → 실행·슬롯·시도 → 규칙 판정(출처 4단) → 개입 → 결과 이벤트 → 보고 스냅샷, 사전 등록·통지·정정·설명 게재권, 모집단 분리·순위 금지·UA 정직·원문 비공개 불변식.

**결합 원칙: 측정은 kplacelab, 좌표는 AEM.** AEM은 kplacelab에 두 가지를 새로 준다.

| 새 측정 층 | 내용 | 왜 kplacelab에만 가능한가 |
|---|---|---|
| **정동 질의 프로브(Affective Probe Tier)** | "조용하고 따뜻한 서귀포 카페", "차분해지는 고전 문단" 같은 **느낌으로 묻는 질문**을 프로브 세트로 추가 | 소비자 질문 코퍼스(K-Brand Lab)에서 느낌 질문 비율을 **먼저 측정**할 수 있고, 프로브 운영·판정 인프라가 있음 |
| **정동 일치 판정(Affect Verdict, 규칙)** | AI 답이 어떤 대상을 "차분하다"고 묘사했을 때 그 대상의 **L2 좌표**(레지스트리)와 부호·크기가 맞는지를 **고정 어휘표→축 부호 매핑 + 분포 대조**로 판정(`judged_by=rule` 유지) | 출처 4단의 "4단 내용이 맞음"을 **정동 차원으로 확장**한 것. AEM L2 레지스트리가 처음으로 "AI 분위기 오답"의 **기준 진실(ground truth)** 이 됨 |

이로써 kplacelab의 주력 프레임 「AI 응답 격차」 옆에 **「AI 정동 격차(AI Affect Gap)」** 가 선다 — "AI가 그 장소·상품·콘텐츠의 분위기를 틀리게 말하는 비율". 측정 대상은 기관이 아니라 **브랜드·POI·골목·콘텍츠**(K-Brand Lab·Local Radar 층)이며, 정답노트의 공공기관 측정 경계(장소 브랜드·역량을 재지 않음)는 건드리지 않는다.

**AEM이 kplacelab에서 가져오는 것:** 사전 등록 레지스트리(모든 H-실험의 `preregistered_experiment` 참조처), 통지·정정·설명 게재권 절차(VibeSpec L1 자기선언 vs L2 측정 격차 공개 시 필수), 규칙 판정 원칙, 모집단·분모 공개 규율.

**첫 90일 목표:** H-P3 "소비자 질문 중 느낌 질의 비율"(K-Brand Lab 코퍼스, 시장 크기 수치) → H-P1 "VibeSpec L2 발행 전후 정동 질의 인용률"(kplacelab 전후 설계, 인과 단정 금지 INV-11) → H-P2 "AI 정동 묘사 정확도 베이스라인"(브랜드·POI 50개).

---

## 1. 현황 진단 (저장소 기준)

### 1.1 kplacelab 자산과 AEM에서의 역할
| 자산 | 위치 | AEM 역할 |
|---|---|---|
| 불변식 INV-1~7(모집단 비합산·4단 판정·순위 금지·자발 표본 분모·차단 비우회·원문 비공개·측정 조건 필수) | `AGENTS.md`, `docs/adr` | AEM 발행 측정의 **규율**로 그대로 채택 |
| 출처 4단 판정 + `robots_verdict` | measurement-spec, `spec_verdicts` | 정동 판정의 틀(5단 "정동 일치" 추가 검토) |
| 규격 저장소(산식 `sealed/`, `judged_by=rule`, 원문 전량 보존, 금지 키 린트 `tools/validate.py`) | `docs/measurement-spec` | 정동 어휘표·매핑은 **공개**(변환표), 판정 임계는 sealed 정책 따름 |
| K-Brand Lab: 질문 수집→과제→측정→정본·판정→공개→재측정, `kb_probes/measurement_runs/slots/attempts/answer_assessments/interventions/outcome_events/report_snapshots`, INV-01~12 | PRD v3, `20260910000021` | **유료 측정 프로젝트의 그릇** — PRD-12·11 산출물을 "정동 모듈"로 탑재 |
| Local Radar SMB: `kbl_local_cohorts/shops/canonical_facts/discovery_probes/mentions/fact_results` | `20261017000003` | **골목 정동 지도(PRD-27)의 측정 파트너** |
| 사전 등록·통지·인용(`notifications_citations_prereg`), 정정(`questions_statements_corrections`), 시민 신고 | `…013`, `…012`, `…0915000002` | AEM 전 실험의 **사전 등록 레지스트리·정정 절차** |
| 가시성 분석(`sov-analyzer`, `scorer`, `verification-scorer`, `diamond-analyzer`, `vip-renderer`) | `lib/aeo` | PRD-8 ASoV 산출의 **실제 엔진** |
| Policy Theme Lab, 정답노트 1단계, maps·billing | 기타 | 공공·지도·과금 — 정동 측정과 분리 유지 |

### 1.2 공백 (서로에게 없는 것)
| 쪽 | 공백 |
|---|---|
| kplacelab | 사실(fact) 판정은 있지만 **분위기·정동 묘사의 맞고 틀림**을 판정할 기준 진실이 없음 → 소비자 질문의 큰 몫(느낌 질의)을 측정 못 함 `[가설: 비율은 H-P3로 측정]` |
| kplacelab | 정본(canonical fact)에 **정동 좌표 유형** 없음 |
| AEM | PRD-8 가시성 측정이 설계만 있고 운영 인프라·규율(통지·정정·분모) 없음 |
| AEM | 실험 사전 등록을 둘 **레지스트리**가 문서(백서 15장)에만 있음 |
| 둘 다 | 정동 어휘("차분한", "힙한", "따뜻한")를 12축 부호로 매핑하는 **공개 변환표** 없음 |

---

## 2. 결합 원칙

### 2.1 지키는 것(kplacelab 측)
1. 산식 비공개 정책(`sealed/`) — AEM은 정동 **매핑표**(어휘→축 부호, 공개 가능한 변환표)만 제공, 판정 임계·가중은 kplacelab 정책에 따름.
2. `judged_by=rule` — LLM은 응답 원문에서 **정동 묘사 어구 추출**까지만, 일치 여부는 어휘표·분포 대조 규칙.
3. 순위·등급·총점 금지 — "정동 격차"도 분위 밴드·상태 표시로만. INV-3 그대로.
4. 정답노트(공공기관) 층은 **정동 측정 대상에서 제외**(규격 저장소 §0: 장소 브랜드·역량을 재지 않음). 정동 측정은 K-Brand Lab·Local Radar 층에서만.
5. 모집단 분리·분모 공개·측정 조건 필수(`method_version`+`axisSchemaVersion` 둘 다 기록).

### 2.2 지키는 것(AEM 측)
좌표 분포·버전·적합성 레벨, L1 비노출, PageNumeric, 사전 등록만 성과 수치, 본인 데이터만(사람 좌표는 kplacelab에 올라가지 않음).

### 2.3 바꾸는 것
| 대상 | 변경 |
|---|---|
| PRD-8 | §가시성 측정 전체를 "kplacelab 정동 프로브 Tier에 위임"으로 개정(부록 v1.2). 200개 프롬프트군은 kplacelab `kb_probe_sets`로 이관 |
| kplacelab 정본 | `canonical fact` 유형에 `vibespec`(C-0 `VibeVector`, L2 이상, `measurementRef`) 추가 — 브랜드·POI·골목·콘텐츠 |
| kplacelab 판정 | `spec_verdicts`/`kb_answer_assessments`에 **정동 일치 판정** 추가(규칙) |
| kplacelab 프로브 | 정동 질의 Tier(한국어·영어·일본어… K-STYLE 8언어와 정합) |
| 백서 15장 | 실험 사전 등록처 = kplacelab prereg 레지스트리 |
| Local Radar | 골목 코호트에 PRD-27 구간·시간대 좌표 연결 |

### 2.4 하지 않는 것
사람(소비자) 좌표 수집·저장 · 정답노트 공공기관 층에 정동 지표 추가 · 정동 격차로 순위표 · AI 응답 원문 공개 · 산식 공개.

---

## 3. 가치 극대화 방안 (주체 × 가치)

| 주체 ↓ / 가치 → | ① 측정·진단 | ② 생성·제어 | ③ 매칭·연결 | ④ 발행·유입 |
|---|---|---|---|---|
| **브랜드·상품**(K-Brand Lab) | 3.1 정동 격차 베이스라인(AI 묘사 vs L2) | 3.4 개입 설계(VibeSpec L2 발행·콘텍츠 톤 수정) → 전후 | 3.5 질문 지도 × 좌표: 느낌 수요 → 상품 적합 | 3.2 정동 프로브 인용률 시계열 |
| **POI·골목**(Local Radar) | 3.1 + PRD-27 구간 좌표 | 3.4 공동 앰비언스 전후 | 3.5 느낌 질의 → 골목 | 3.2 |
| **콘텐츠·IP**(D-MOMENT·B2L·언론) | 3.1 콘텐츠 정동 묘사 정확도 | 3.4 L6 게이트 산출물 전후 | — | 3.2 CANON·canon.json 인용 |
| **조직·공공**(언론·협회·지자체) | 3.6 「AI 정동 격차」 공표(밴드) | — | 3.7 L3 제3자 검증 네트워크(PRD-25) | 3.6 기사·차트·칼럼 |
| **연구**(대학·AEM 실험) | 3.3 사전 등록 레지스트리 | — | — | 3.3 근거 대장 공개 |

### 3.1 정동 격차 베이스라인 — 「AI 정동 격차」
* 대상: 브랜드·POI·골목·콘텐츠 중 **L2 좌표 보유 항목**(레지스트리 PRD-0). L2가 없는 항목은 측정 불가로 분리(분모 공개).
* 절차: 정동 질의 프로브 실행 → 응답 원문 보존(비공개) → LLM이 **묘사 어구만 추출**(`"조용한"`, `"활기찬"`) → 공개 어휘표로 축 부호·강도 매핑(예 조용한 → v2 −, 활기찬 → v2 +) → L2 분포와 대조(부호 일치 + |z| 임계는 sealed) → 판정 `match / mismatch / unspecified / unmeasurable`.
* 산출: 항목별 판정 분포, 모델·언어·`method_version`·`axisSchemaVersion`별 분리. 순위 없음.
* 지표 이름 고정: **「AI 정동 격차」**(변주 금지, K13 확산 원칙과 동일).

### 3.2 정동 프로브 인용률 시계열 (PRD-8 측정의 실체)
* 프로브 세트: 모달리티·도메인별 느낌 질의(공간 60·상품 40·콘텐츠 40·골목 30·의료 경험 비의료 30 = 200, PRD-8 설계 이관). 언어 8종(K-STYLE 정합).
* 판정: 기존 출처 4단(검색에 뜸 → AI가 읽음 → 첫 근거 → 내용 맞음) + **5단 정동 일치**(3.1). 5단은 4단 통과 항목에만.
* 시계열: 주간, VibeSpec 발행·정정·개입 시점 표시. 전후 비교는 INV-11(인과 단정 금지) 그대로 — "전후 변화"로만 보고.

### 3.3 사전 등록 레지스트리 — AEM 전 실험의 등록처
* 백서 15장·모든 PRD의 H-실험(H0~H5, H2-B2L, H3-B2L, H-F1~4, H-S/K/C/G, H-P1~3)을 kplacelab prereg 테이블에 등록(가설·1차 지표·분석·표본·동결 hash).
* PageNumeric `outcome_stat.preregistered_experiment`의 참조 URI = kplacelab prereg ID. **단일 근거 대장**.
* 공개: 결과 통과·실패 무관, 정답노트의 공표 규율(통지·설명 게재권)을 브랜드·POI에도 적용.

### 3.4 개입 설계와 전후 — K-Brand Lab 프로젝트 "정동 모듈"
* K-Brand Lab 유료 프로젝트에 모듈 추가: (a) 브랜드 VibeSpec 빌더(PRD-12, L1→L2), (b) 패키지 바이브 테스트(PRD-11), (c) 콘텐츠 톤 진단(PRD-9), (d) VibeSpec L2 발행(PRD-8), (e) 전후 측정(3.2). `kb_interventions`에 개입 유형 `vibespec_publish / content_tone_revision / ambience_change` 추가, `kb_outcome_events`로 결과 수집.
* 납품물: 질문 지도 + 정동 격차 베이스라인 + L2 좌표 + 발행 + 전후 시계열 — **하나의 프로젝트, 하나의 근거 버전**(K-Brand Lab 원칙 §1.1 그대로).

### 3.5 질문 지도 × 좌표 — 느낌 수요의 정량화
* K-Brand Lab 질문 코퍼스에서 **느낌 질의 비율**과 느낌 어휘 분포를 측정(H-P3) → 어떤 축(v2 각성? d2 회복? c2 전통?)으로 소비자가 묻는지 → 레지스트리 항목과 매칭해 "수요는 있는데 L2 좌표가 없는 영역"(측정 공백 지도)을 브랜드·지자체에 제시 → 측정 상품 수요 창출.
* Local Radar: 골목 코호트별 느낌 질의 발견 멘션(`kbl_local_discovery_mentions`) → PRD-27 KPI의 "방문자 적합도" 외부 지표.

### 3.6 공표·확산 — 「AI 정동 격차」 기사·차트
* 디스패치·BNT·뷰티경제·LOCALOG에 분위 밴드 차트(순위 아님)와 "느낌으로 찾는 AI 검색" 칼럼. 측정 방법 공개(FR-8), 산식 비공개.
* 공표 전 통지·정정·설명 게재권: 브랜드·POI에도 정답노트와 같은 절차(진입장벽=신뢰).

### 3.7 L3 제3자 검증 네트워크
* PRD-25(비의료 경험 인증)·PRD-27(골목)의 **L3 검증자** = kplacelab 검토자 풀(K-Brand Lab §7 독립 검토, INV-06 역할 분리). 측정(AEM 패널)과 검증(kplacelab 검토)의 분리.

---

## 4. 데이터·계약 설계

### 4.1 흐름
```
AEM 레지스트리(PRD-0) ── L2 VibeSpec ──▶ kplacelab 정본(canonical fact: vibespec)
kplacelab 프로브(정동 Tier) ──▶ 실행·원문(비공개) ──▶ 어구 추출(LLM) ──▶ 규칙 판정(어휘표×L2 분포)
                                                                      │
                 ┌─ 정동 격차 베이스라인 · 인용률 시계열 · 밴드 공표 ◀───┘
                 └─ prereg 레지스트리 ◀── AEM 전 실험 등록 · 결과 공개
K-Brand Lab 프로젝트 ──▶ 개입(vibespec_publish …) ──▶ 전후(outcome_events)
Local Radar 골목 코호트 ◀──▶ PRD-27 구간·시간대 좌표
```
사람 좌표(MVA·VF·VBTI 상태)는 **어느 경로로도 kplacelab에 들어가지 않는다.**

### 4.2 계약(신규, C-0 네임스페이스)
| 계약 | 내용 | 핵심 거부 규칙 |
|---|---|---|
| `AffectLexicon` | 어휘 → {axisKey, sign, strength∈{weak,strong}}, 언어별, 버전 | 축 키는 `axisSchemaVersion`의 축 집합만; 미등록 어휘는 `unspecified` |
| `AffectProbe` | 느낌 질의 프로브(언어, 도메인, 대상 유형, 기대 축) | 대상 유형 ∈ {brand, product, poi, alley, content}; `public_unit` **거부** |
| `AffectVerdict` | `{probeRunRef, entityRef, extractedTerms[], mappedAxes[], l2Ref, verdict, judgedBy:'rule', methodVersion, axisSchemaVersion}` | `judgedBy` const `rule`; `l2Ref` 없으면 verdict는 `unmeasurable`만 허용 |
| `CanonicalFactVibeSpec` | 정본 유형 `vibespec` = C-0 `VibeVector`(L2/L3) + `measurementRef` + 권리·공개 범위 | L1 거부; `exportable` 범위는 K-Brand Lab INV-10 |
| `PreregRecord`(참조) | 기존 prereg 테이블의 AEM 확장 필드(`hypothesisId`, `axisSchemaVersion`, `pap_hash`) | 동결 후 변경 거부 |

### 4.3 DB 변경안(초안, 스테이징)
* `kb_canonical_revisions.fact_type` enum에 `vibespec`; 값은 jsonb(C-0) + `measurement_ref`.
* `kb_probe_sets.tier` 에 `affect`; `kb_probes.expected_axes jsonb`.
* `kb_answer_assessments`에 `affect_verdict text check in ('match','mismatch','unspecified','unmeasurable')`, `extracted_terms jsonb`, `mapped_axes jsonb`, `lexicon_version`, `axis_schema_version`; `judged_by` check 유지(`rule`).
* `kbl_local_shops`·`kbl_local_cohorts`에 `vibespec_ref`(레지스트리 URI), 코호트에 `alley_segments jsonb`(PRD-27).
* `prereg`(`…013`)에 `hypothesis_id`, `axis_schema_version`, `pap_hash`, `owner_system` 열.
* `measurement-spec/data/codes/affect_lexicon.ko.json` 등 공개 어휘표(변환표는 산식이 아니므로 공개; 임계는 `sealed/`).

### 4.4 규율 매핑(둘의 불변식 통일표)
| kplacelab | AEM | 통일 |
|---|---|---|
| INV-7 `method_version` | `axisSchemaVersion` | 둘 다 NOT NULL, 다른 버전 간 비교 금지 |
| INV-3 순위 금지 | 확률·순위 비노출 | 밴드·상태만 |
| INV-6 원문 비공개 | 사람 좌표 비공개 | 공개 경로에 원문·개인 0 |
| INV-11 인과 단정 금지 | 성과 통계는 사전 등록만 | "전후 변화"+prereg ID |
| `judged_by=rule` | 생성 후 측정·선택(LLM은 후보·추출만) | LLM 판정 금지 |
| INV-10 공개 범위 | ConsentScope·권리 확인 소스 | 비공개 자료 정본 전환 금지 |

---

## 5. 실험(사전 등록, kplacelab prereg)
| ID | 질문 | 설계 | 1차 지표 | 비고 |
|---|---|---|---|---|
| **H-P3** | 소비자 질문 중 느낌 질의 비율·축 분포 | K-Brand Lab 코퍼스 + 공개 질문 수집, 코더 2인 일치 κ≥.7 | 비율(언어·도메인별), 축 빈도 | **시장 크기 수치** — 첫 공표 후보 |
| **H-P2** | AI 정동 묘사 정확도 베이스라인 | L2 보유 항목 50 × 모델 3 × 언어 2, 주 2회 4주 | match율(분모 공개) | 「AI 정동 격차」 첫 수치 |
| **H-P1** | VibeSpec L2 발행 전후 정동 질의 인용률·일치율 | 항목 수준 전후, 대조군(미발행), 8주 | 1~5단 통과율 변화 | 인과 단정 금지, 전후만 |
| H-P4 | 어휘표 매핑의 사람 일치 | 어구 500 × 평정자 n≥10 | 매핑 일치율 | 어휘표 버전 승격 기준 |

---

## 6. 저장소 변경안(계획 — kplacelab 팀 전달용, 구현 지시 후)
| 영역 | 변경 | 소유 |
|---|---|---|
| `docs/adr/00xx-affect-tier.md` | 정동 Tier 도입 ADR: 측정 대상 층(K-Brand Lab·Local Radar만), 규칙 판정, 어휘표 공개·임계 sealed | kplacelab |
| `docs/measurement-spec/schema/affect_*.schema.json`, `data/codes/affect_lexicon.*.json` | 계약 4종 + 공개 어휘표, `tools/validate.py` 금지 키 확장(순위·총점 그대로) | 공동 |
| `supabase/migrations/2026xxxx_affect_tier.sql` | §4.3 | kplacelab |
| `lib/aeo/affect-extractor.ts`(LLM 추출만), `lib/aeo/affect-verdict.ts`(규칙) | 5단 판정 | kplacelab |
| `lib/aeo/sov-analyzer.ts` | 정동 Tier 인용률 집계(분모 분리) | kplacelab |
| K-Brand Lab PRD v3 → v3.1 부록 | §8 측정에 정동 모듈, §14 납품물·수익에 PRD-11/12 모듈 | 공동 |
| AEM PRD-8 v1.2 부록 | 측정 위임, 프롬프트군 이관, 인용 지표 정의를 kplacelab 용어로 | AEM |
| 백서 15장 | 사전 등록처 = kplacelab prereg | AEM |

테스트: T-P1 `public_unit` 대상 정동 프로브 거부 · T-P2 `judged_by≠rule` 거부 · T-P3 L2 없는 항목 `unmeasurable`만 · T-P4 공개 API에 원문·정동 원문 0 · T-P5 모집단·언어·모델 분리 집계 · T-P6 prereg 동결 후 변경 거부.

---

## 7. 로드맵·지표
| 단계 | 기간 | 산출 |
|---|---|---|
| M0 | 2주 | ADR, 계약·어휘표 v0.1(한·영), prereg 확장, PRD-8 v1.2 부록 |
| M1 | 4주 | H-P3 분석(시장 수치), 정동 프로브 Tier 200 등록, 5단 판정 스테이징 |
| M2 | 6주 | H-P2 베이스라인 50항목, 첫 「AI 정동 격차」 밴드 공표(통지·정정 절차 후) |
| M3 | 8주 | K-Brand Lab 정동 모듈 첫 유료 프로젝트 1건, H-P1 전후 착수, Local Radar×PRD-27 PoC(사계 또는 동문) |

**북극성:** L2 정본 보유 항목 수 / 정동 프로브 일치율 시계열 / 정동 모듈 유료 프로젝트 수.
**보호:** 순위·등급 산출 0, 원문 노출 0, 사람 좌표 유입 0, 공공기관 층 정동 지표 0.

## 8. 결정 요청
| ID | 사안 | 권고 |
|---|---|---|
| D-P1 | 정동 측정 대상 층 | K-Brand Lab·Local Radar만, 정답노트 공공 층 제외(ADR 명시) |
| D-P2 | 어휘표 공개 여부 | 매핑표 공개(변환표), 임계·가중은 sealed |
| D-P3 | PRD-8 측정 위임 | 전면 위임, AEM은 발행·계약만 |
| D-P4 | 프레임 명칭 | 「AI 정동 격차」 고정, 변주 금지 |
| D-P5 | 첫 공표 매체·순서 | H-P3(시장 수치) → H-P2(베이스라인) 순, 매체는 kplacelab 확산 트랙 따름 |

## 9. 리스크
* **어휘 매핑의 문화·언어 편차**: 언어별 어휘표 분리, H-P4로 승격 기준, 미등록은 `unspecified`.
* **L2 항목 부족으로 분모가 작음**: 분모 공개 원칙으로 그대로 보고; 측정 공백 지도가 오히려 상품.
* **정정 요청 폭증**: 브랜드 L1 자기선언과 L2 격차 공개 시 반발 → 통지·설명 게재권 절차 선행, 격차는 밴드로만.
* **두 저장소의 버전 불일치**: `method_version`×`axisSchemaVersion` 조합을 측정 조건 키로, 어느 하나 바뀌면 비교 중단.

## 부록 A. 마스터 인덱스 반영
§2.2 "7. kplacelab 결합 계획 — 정동 프로브 Tier, 정동 일치 규칙 판정, prereg 레지스트리, K-Brand Lab 정동 모듈, Local Radar×PRD-27" · §3 의존: `PRD-8 → kplacelab(측정 위임)`, `PRD-0 → kplacelab(정본 vibespec)`, `백서 15장 → kplacelab prereg`, `PRD-27 ↔ Local Radar`, `PRD-25/27 L3 → kplacelab 검토자 풀`.
