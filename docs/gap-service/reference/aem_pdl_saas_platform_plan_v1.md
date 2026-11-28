# AEM-PDL 멀티테넌트 SaaS 플랫폼 기획 v1.0
## 사업화와 리빙랩을 동시에 돌리는 플랫폼 — VBTI(측정 리빙랩 서비스)·kplacelab(격차·사전 등록·공표 서비스)을 개선하고, 얇은 `aem-pdl` 오케스트레이션·레지스트리 층을 얹어 멀티테넌트로 공급한다

- 작성: Lee Sangeun / ㈜디지털미디어네트워크, 2026-11-07 · 상태: **가설 단계**(구현 0, 테넌트 0, L2 데이터 0)
- 기반: AEM-PDL v1.0, 자동화·에이전트 운영 아키텍처 v1.0, 세션 종합 로드맵 v1.0 §5.1, VBTI m4 문서 세트, kplacelab affect-tier 문서 세트, C-0 공통 계약 v1.1, PRD-0 레지스트리, PRD-13 패널 운영, 격리 규칙 R1~R14
- 짝 산출물: 레포 문서 세트 3종 — `aem-pdl`(신규) · `vbti/docs/m5-measurement-service/` · `kplacelab/docs/gap-service/`

---

## 0. 한 장 요약

**플랫폼 한 줄:** 테넌트(브랜드·미디어·에이전시·D-Lab·지자체·연구자)가 자기 상품을 AEM-PDL 8칸에 올려 놓으면, 플랫폼이 **측정(VBTI)·격차·사전 등록·전후 측정(kplacelab)·레지스트리·게이트·채점(aem-pdl)**을 서비스로 제공하고, 상업 표면(AI홈피·LOCALOG·D-Lab·팩토리)은 플랫폼 밖에서 결과를 소비한다.

**세 레포 + 공통 계약(합치지 않는다)**
```
                     ┌──────────────── 상업 표면(테넌트 쪽, 플랫폼 밖) ────────────────┐
                     │ AI홈피 · LOCALOG/VIM · BNT K-STYLE · D-Lab · AEO 팩토리 · B2L │
                     └──────────────▲──────────────────────────▲──────────────────────┘
                                    │ 결과(파생·제품 데이터만)   │ 주문·확인 이벤트(사람)
┌───────────────────────────────────┴──────────────────────────┴──────────────────────┐
│  aem-pdl (얇은 층)  레지스트리 PRD-0 · 상품 상태 기계 · 칸별 게이트 테스트 · 에이전트 A0~A7 │
│                     모델북 · 테넌트/플랜/과금 · R·완주 대시보드 · 공통 계약 C-0 정본        │
└──────────┬──────────────────────────────────────────────────┬──────────────────────┘
           │ MeasurementOrder → DerivedRelease               │ ProbeRequest / Prereg / PrePost / Correction
┌──────────▼───────────────────────┐          ┌──────────────▼──────────────────────────┐
│ vbti = 측정 리빙랩 서비스          │          │ kplacelab = 격차·사전 등록·공표 서비스      │
│ 패널·동의·자극·평정·ICC·릴리스     │          │ 프로브·규칙 판정·prereg·전후 측정·정정·공표  │
│ (연구 스키마, 원자료는 안 나감)     │          │ (공공 방화벽, 순위·등급 0, 편집 독립)        │
└──────────────────────────────────┘          └─────────────────────────────────────────┘
```
**왜 이 모양인가:** 세 곳의 격리 규칙이 다르다(연구 스키마 / 공공 방화벽 / 테넌트·과금). 하나로 합치면 가장 약한 격리로 수렴한다. 리빙랩과 사업화를 **동시에** 돌리는 유일한 방법은 둘 사이의 벽을 레포 경계와 계약으로 만드는 것이다.

**멀티테넌트의 핵심 규칙 넷**
1. 테넌트는 측정을 **주문**할 수 있지만 원자료(평정자 개인 응답)는 어떤 플랜에서도 받지 못한다 — 받는 것은 `DerivedRelease`(분포·n·등급)뿐.
2. 패널·참여자는 **VBTI 리빙랩 소속**이고, 동의 범위가 상업적 재사용을 **열거**한다. 테넌트가 바뀌어도 동의가 따라가지 않는다.
3. 공표(「AI 정동 격차」)는 kplacelab 편집이 맡고, 어떤 테넌트의 플랜·결제도 공표 결과를 바꾸지 못한다(공개 표본 규칙).
4. 게이트 통과 이벤트(`ConfirmationEvent`·투표·봉인)는 사람만 발행한다. 에이전트·테넌트 API 키로는 생성할 수 없다(스키마·RLS·Semgrep 세 겹).

**순서:** Phase 0(11~12월, UI 없음) C-0 v1.1 동기화 + VBTI에 주문·A1 + kplacelab에 affect-tier·프로브 API → Phase 1(1~2월) `aem-pdl` 레포(레지스트리·상태 기계·봉인·대시보드) → Phase 2(3~8월) 테넌트·플랜·과금·셀프서브 → Phase 3(2027H2) 외부 테넌트·API 라이선스.

---

## 1. 플랫폼이 하는 일 / 하지 않는 일

| 한다 | 하지 않는다 |
|---|---|
| 테넌트 상품을 8칸 상태 기계에 올리고 칸별 게이트 테스트를 돈다 | 상업 표면(웹사이트·드롭 페이지·AI홈피)을 호스팅하지 않는다 — 결과를 API로 내보낼 뿐 |
| 측정 주문을 VBTI로 보내고 `DerivedRelease`를 레지스트리에 등록한다 | 평정 UI·패널 모집을 직접 하지 않는다(VBTI) |
| 격차 프로브·사전 등록·전후 측정·정정을 kplacelab에 위임하고 결과를 상품 레코드에 연결한다 | 공표 편집에 관여하지 않는다(kplacelab 편집 독립) |
| 레지스트리(좌표·릴리스·최근접·R 카운트)를 단일 정본으로 운영한다 | 사람(소비자·팬·독자) 좌표를 저장하지 않는다 — 본인 전용 상태는 VF 등 응용의 비수출 저장 |
| 에이전트 A0~A7을 테넌트 격리 안에서 실행하고, 사람 게이트 요청을 발송·대기한다 | 게이트를 자동 통과시키지 않는다 |
| 모델북(기저율·Brier)을 테넌트 횡단 **집계**로 갱신한다(k≥20) | 테넌트 간 개별 데이터 비교·순위를 만들지 않는다 |
| 플랜·과금·사용량(측정 건수·프로브 건수·좌석) | 성과형 과금(묘사 전환·매출 연동)을 하지 않는다 |

---

## 2. 테넌트 모델

### 2.1 테넌트 유형과 역할
| 유형 | 예 | 할 수 있는 것 | 못 하는 것 |
|---|---|---|---|
| **brand** | K-뷰티 브랜드, 소상공인(AI홈피 경유), 책 레이블 | 상품 등록, 측정 주문, 헌장 확정(확인 이벤트), 결과 조회·내보내기 | 원자료, 타 테넌트 데이터, 공표 결과 변경 |
| **media** | BNT·뷰티경제·LOCALOG | 다브랜드 하위 테넌트 운영(섹션형), 발행 연동 | 하위 브랜드 원자료, 편집 외 공표 관여 |
| **agency** | 대행사, D-Lab for Brands | 다브랜드 좌석, 측정 주문 대행, 리포트 | 브랜드 동의 없는 재사용 |
| **lab** | D-Lab(코크리에이션), 연구자 | 합의 투표 운영(PRD-24 계산), 연구 manifest 등록, 집계 조회 | 참여자 개인 데이터 |
| **public** | 지자체·상인회(골목 결 지도) | POI 측정 주문, 공개 지도 발행(밴드·가나다순) | 가게 순위·등급 |
| **platform(DMN)** | 운영자 | 플랜·축 버전·모델북 승인·독립 검토자 지정 | 테넌트 데이터 내용 수정(감사 로그만) |

### 2.2 격리 수준
- **행 수준(RLS):** 모든 제품·파생 테이블에 `tenant_id`, 정책은 `tenant_id = auth.tenant()` + 역할. 플랫폼 운영자는 **읽기 집계만**(개별 행 열람은 감사 로그 남는 break-glass).
- **스키마 수준:** `research`(VBTI 원자료, 테넌트 열 없음 — 테넌트가 아니라 연구 manifest에 묶임) → `derived`(릴리스, 테넌트 소유권 표기) → `product`(상품·이벤트·과금, 테넌트 격리). 연구→파생은 집계 함수만, 파생→제품은 릴리스 참조만.
- **키 수준:** 테넌트 API 키는 `product` 스키마 쓰기 중 **주문·조회**만; `ConfirmationEvent`·투표·봉인 테이블에는 사람 세션(OIDC 역할 `human:<role>`)만 쓰기.
- **공표 방화벽:** kplacelab의 `probe_*`(공공)·`kb_*`·`kbl_local_*`에는 테넌트 식별자가 들어가지 않는다. 플랫폼은 프로브 결과를 **상품 레코드에 연결**만 하고 kplacelab 쪽 테이블에는 테넌트를 쓰지 않는다(ADR-0025 방화벽 유지).

### 2.3 동의와 재사용(리빙랩 ↔ 사업화의 접점)
`ConsentScope` v1.1(제안)에 `reuse` 열거: `{purpose: [measurement, registry, prescription, publication_aggregate], tenant_class: [brand, media, agency, lab, public], retention_days, identifiers: none}`. 참여자는 **상품군 단위**로 동의하고(정할 것 ⓩ), 플랫폼은 주문마다 동의 범위를 검사해 범위 밖이면 측정 주문을 거절한다(`consent_mismatch`). 이것이 R(재사용)의 상한을 정하는 유일한 규칙이다.

---

## 3. 핵심 객체와 흐름

### 3.1 객체(aem-pdl 소유, C-0 위에)
| 객체 | 역할 | 소유 스키마 |
|---|---|---|
| `Tenant`, `Plan`, `Seat`, `UsageRecord` | 테넌트·플랜·좌석·사용량 | product |
| `PdlProduct` | 상품(트랙·상품군·현재 칸·상태·캔버스 참조) | product |
| `RungEvent` | 칸 전이 로그(추가만, `actor_kind: human|agent|system`) | product |
| `GateResult` | 칸별 게이트 테스트 결과(통과·얇게·실패, 수치) | derived |
| `HumanRequest` | 사람 게이트 요청·응답(SLA) | product |
| `ConfirmationEvent` v1.2 | 사람 확인 이벤트(`issued_by_agent=false` 상수, `actor.role` 필수) | product(사람 세션만 쓰기) |
| `MeasurementOrder` | VBTI로 보내는 측정 주문(자극·모달리티·n·동의 범위·테넌트) | product → vbti |
| `RegistryItem`, `RegistryRelease` | 레지스트리 항목(자극·대상)과 릴리스(`DerivedRelease` 참조, `axisSchemaVersion`, 적합성, contextDeltas) | derived |
| `ReuseLink` | 릴리스가 어느 상품에 쓰였는지(R 계산) | derived |
| `ForecastContract`, `SealedEstimate`, `Resolution` | 4칸 질문 계약·봉인·해소(kplacelab prereg 참조) | product/derived |
| `ModelbookEntry` | 트랙·특성별 기저율·Brier(테넌트 횡단 집계 k≥20) | derived(플랫폼) |

### 3.2 한 상품의 한 바퀴(흐름)
```
테넌트: 상품 등록(캔버스) ─▶ A0 격차 레이더(kplacelab ProbeRequest) ─▶ [0 통과]
 ─▶ MeasurementOrder(VBTI) ─▶ 패널 평정(VBTI 내부) ─▶ DerivedRelease ─▶ RegistryRelease 등록 ─▶ ICC 게이트 [1 통과/얇게]
 ─▶ A2 목표 좌표 계산 ─▶ HumanRequest(target_set) ─▶ 사람 ConfirmationEvent ─▶ [2 통과]
 ─▶ A3 후보 생성(테넌트 쪽 또는 플랫폼 에이전트) ─▶ 후보 MeasurementOrder ─▶ A3' 세 게이트 ─▶ (합의 투표: lab 테넌트) ─▶ [3 통과]
 ─▶ A4 ForecastContract 초안 ─▶ 사람 봉인 ≥2 + LLM 1 + 기저율 ─▶ kplacelab prereg hash ─▶ [4 통과]
 ─▶ 테넌트 쪽 선주문·사용(해소 데이터 API로 수신) ─▶ A5 기준선 판정 ─▶ [5 통과]
 ─▶ A6 발행 패키지(VibeSpec 세트 L2·PageNumeric·린트) ─▶ 테넌트 표면이 발행 ─▶ kplacelab 전후 측정 예약 ─▶ [6 통과]
 ─▶ A7 해소·Brier·회고 초안 ─▶ 사람 회고 확정 ─▶ ModelbookEntry 갱신(승인) ─▶ 다음 0칸 소재
```
모든 전이는 `RungEvent`에 추가만 된다. `waiting_human` 상태는 에이전트가 바꿀 수 없다.

### 3.3 서비스 간 API(요지 — 상세는 레포 세트 `spec/06_API.md`)
| 방향 | 엔드포인트(요지) | 계약 |
|---|---|---|
| aem-pdl → vbti | `POST /orders`(MeasurementOrder) · `GET /orders/{id}` · `GET /releases/{id}`(DerivedRelease) · `POST /stimuli/import`(StimulusImport) | C-0 Measurement, VBTI m4 스키마 |
| vbti → aem-pdl | `POST /registry/releases`(릴리스 송출, PR-6) · 웹훅 `order.completed` | RegistryRelease |
| aem-pdl → kplacelab | `POST /probes`(ProbeRequest: 대상·질의 셋·모델·언어) · `POST /prereg`(PAP·hash) · `POST /prepost`(발행 시점·대상) · `GET /corrections` | affect_probe, prereg_record_ext |
| kplacelab → aem-pdl | 웹훅 `probe.completed`(affect_verdict 4값·밴드·분모) · `resolution.recorded` | affect_verdict |
| 테넌트 → aem-pdl | `POST /products` · `POST /products/{id}/orders` · `POST /products/{id}/resolutions`(해소 데이터) · `GET /products/{id}/publish-package` · `GET /registry/nearest`(동의 범위 안) | PdlProduct, PageNumeric |
| 사람 세션 → aem-pdl | `POST /confirmations` · `POST /votes` · `POST /seals` · `POST /retros` | ConfirmationEvent v1.2 |

---

## 4. 플랜·과금(가정, 성과형 0)

| 플랜 | 대상 | 포함 | 가격(가정) | 사용량 과금 |
|---|---|---|---|---|
| **Starter** | 소상공인·단일 브랜드(AI홈피 경유) | 상품 3, 레이더 월 1, 세트 측정 주문 월 1, 발행 패키지 | 월 3~5만 원(측정 실비 포함) 또는 AI홈피 플랜 내 포함 | 추가 측정 건당 3~5만 원 |
| **Brand** | 수출 브랜드·책 레이블 | 상품 10, 레이더 월 4(언어 2), 측정 월 3, 질문 계약·봉인, 전후 측정, 대시보드 | 월 30~50만 원 | 측정 건당, 언어 추가 |
| **Media/Agency** | BNT·뷰티경제·대행사·D-Lab for Brands | 하위 테넌트 N, 좌석, 일괄 주문, 브랜드별 리포트 | 월 50~150만 원 + 하위 브랜드당 | 측정·프로브 실비 |
| **Lab** | D-Lab 코크리에이션·연구자 | 합의 투표 운영, 연구 manifest, 집계 API, 봉인 라운드 | 월 50만 원 + 투표 건당 / 연구자 무료(집계만) | — |
| **Public** | 지자체·상인회 | POI 측정 일괄, 골목 지도 발행(밴드), 공개 API | 사업비 단위(300~500만 원/권역) | — |
| **API** (2027H2) | 외부 서비스 | 레지스트리 최근접·릴리스 조회(동의 범위 안) | 호출량 | — |
원가 축: 사람 평정(건당 3~5만 원, 두 층 모델로 편 단위는 0), 프로브(브랜드·월 1~2만 원), 인프라·토큰(상품·월 1만 원 안팎). **DMN 공급 원가 40% 규칙**(D-Lab)은 Agency 플랜 안의 공급 계약으로 표현한다.

---

## 5. 리빙랩과 사업화를 동시에 — 거버넌스

| 장치 | 내용 | 어디서 강제 |
|---|---|---|
| 연구 manifest 우선 | 모든 측정은 연구 manifest(PAP)에 속한다. 상업 주문도 manifest `commercial-order-<tenant_class>`로 등록되어 사전 등록 레지스트리에 남는다 | vbti `studies/`, kplacelab prereg |
| 동의 열거 | 참여자 동의 범위 밖 주문은 거절 | aem-pdl 주문 검사 + vbti 수신 검사(이중) |
| 측정 독립 | 측정 운영은 DMN(vbti) 소속, 테넌트·D-Lab 영업과 보고선 분리 | 조직 + RLS(테넌트는 원자료 0) |
| 편집 독립 | 공표는 kplacelab 편집, 테넌트 플랜과 무관 | kplacelab 방화벽, 공개 표본 규칙 |
| 사람 게이트 | 확인·투표·봉인·회고는 사람 세션만 | 스키마 상수 + RLS + Semgrep |
| 집계 공개 | 모델북·범주 비교는 k≥20, 밴드, 가나다순 | derived 뷰 |
| 축 버전 거버넌스 | `candidate`→`confirmed`는 S-D1 통과 + 플랫폼 운영자 확인 게이트; 변경 시 모든 릴리스에 매핑 버전 | aem-pdl 축 레지스트리 |
| 감사 로그 | 운영자 break-glass 열람·규칙 변경·플랜 변경 전부 기록 | product `audit_log` |
| 포스트모템 | 실패한 기준선·예측은 회고 문서로, 모델북 반영 | A7 + 사람 확정 |

---

## 6. 개선 범위 — 두 레포에 더하는 것

### 6.1 vbti → m5 측정 리빙랩 서비스(`docs/m5-measurement-service/`)
| 추가 | 내용 | m4와의 관계 |
|---|---|---|
| `MeasurementOrder` 수신 API | 테넌트 주문(자극 참조·모달리티·n 목표·동의 범위·마감) → 세션 생성 | PR-6 수입·송출 위에 |
| A1 측정 조정자 | 패널 배정·발송·독촉·n/ICC 판정·`DerivedRelease` 생성(평정은 절대 안 함) | PRD-13 구현 |
| `ConsentScope` v1.1 재사용 열거 | 동의 양식·DB·주문 검사 | R의 상한 |
| 패널 풀 운영 | 일반·훈련·장애인 리더 패널 1기(접근성), 보상 원장 | PRD-13 |
| ICC 게이트 | 축별 통과/얇게/미달 판정과 등급 표기 | 10_VERIFICATION 게이트 확장 |
| 주문 → 릴리스 웹훅 | aem-pdl 레지스트리 송출 | PR-6 |
| 유지 | 연구 스키마 격리, opt-in, 본질화 금지, legacy 보존 | 전부 그대로 |

### 6.2 kplacelab → 격차·사전 등록·공표 서비스(`docs/gap-service/`)
| 추가 | 내용 | affect-tier와의 관계 |
|---|---|---|
| 프로브 API(`ProbeRequest`/`ProbeResult`) | 대상·질의 셋·모델·언어 → affect_verdict 4값·밴드·분모 | PWP01 프로브 셋 위에 |
| 공유 prereg API | PAP 제출·hash·frozen_at·해소 기록 | ADR-0030 구현 |
| 전후 측정 API | 발행 시점 등록 → 분기 재프로브 → 시계열 | 5단 판정 |
| 정정·통지 API | 대상 브랜드 통지, 정정 요청 수신·처리 상태 | 기존 정정 체계 |
| 방화벽 보강 | 테넌트 식별자 비저장, `kb_*`/`kbl_local_*`에만, 공공 `probe_*` 격리 유지 | ADR-0025·0028 |
| 유지 | 규칙 판정(`judged_by=rule`), 순위·등급·총점 0, 봉인 공식, 공개 어휘 | 전부 그대로 |

### 6.3 aem-pdl(신규, 얇게)
레지스트리 PRD-0 최소판, 상품 상태 기계·게이트 테스트 러너, 에이전트 A0~A7 러너(쓰기 권한 1종씩), 모델북, 테넌트·플랜·과금·사용량, R·완주 대시보드, C-0 정본 호스팅(`$id` 네임스페이스), 축 버전 레지스트리. **금지:** 평정 UI, 프로브 로직, 공표 편집, 상업 표면.

---

## 7. 기술 메모
- 스택: Next.js + Supabase(RLS) — 세 레포 공통. aem-pdl은 Supabase 프로젝트 분리(테넌트 데이터와 연구 데이터가 같은 DB에 있지 않게).
- 계약: JSON Schema(C-0 draft-07 호환, kplacelab 2020-12) — `$id` 네임스페이스 `https://answerbiz.kr/ns/contracts/{common,pdl,vbti,kpl}/…`. 검증은 각 레포 `validate_*.py` + aem-pdl `validate_pdl.py`(교차 참조).
- 이벤트: 웹훅 + 서명, 멱등 키, 재시도. `RungEvent`는 append-only(트리거로 UPDATE/DELETE 차단).
- 에이전트 러너: 칸별 큐, 각 에이전트는 서비스 역할 키 1개(쓰기 테이블 1종), `ConfirmationEvent` 테이블 쓰기 불가(RLS). Semgrep: 에이전트 코드 경로에서 confirmations/votes/seals insert 금지.
- 다국어: 어휘 사전 ko·en → ja·zh·es(언어별 평정, 번역 아님).
- 관측: 테넌트별 사용량, 칸별 체류 시간, 사람 게이트 대기, R, 완주, ICC, Brier.

---

## 8. 로드맵(세션 종합 로드맵과 동기화)
| 단계 | 기간 | vbti | kplacelab | aem-pdl | 통과 조건 |
|---|---|---|---|---|---|
| **Phase 0** 측정이 돈다 | 2026-11~12 | C-0 v1.1 동기화, `MeasurementOrder` 수신(수동 가능), A1 최소, ConsentScope v1.1, 패널 1기 | affect-tier 반영, 프로브 셋 실행(수동 API) | 계약 정본·레지스트리 테이블 초안만(UI 0) | 12월 150 POI + 2.5칸 3곳 + 교육 평정 1회가 **이 경로로** 기록됨, G0 ICC |
| **Phase 1** 한 바퀴가 기록된다 | 2027-01~02 | 릴리스 웹훅, ICC 게이트 자동 | prereg API, 전후 측정 API | 레지스트리·상태 기계·게이트 러너·봉인·R 대시보드, 테넌트 2종(brand·lab) 수동 등록 | 완주 1건(M4 또는 M7)이 `RungEvent`로 재구성됨, G1 |
| **Phase 2** 테넌트가 스스로 쓴다 | 2027-03~08 | 주문 셀프서브, 패널 2기 | 정정 API, 공표 2·3호 연동 | 플랜·과금·사용량, media/agency/public 테넌트, 에이전트 A0~A7 전부, 모델북 1판 | 테넌트 ≥10, R≥3, 해소 ≥10건, G2 |
| **Phase 3** 밖으로 | 2027-09~ | 다국어 패널 | 격차 지도 API(G5) | API 플랜, 축 `confirmed` 거버넌스, 외부 lab 테넌트 | 외부 테넌트 ≥3, 해소 ≥30, G3 |

---

## 9. 지표
- **플랫폼 북극성:** 완주 건수 · R 중앙값 · 활성 테넌트 수(월 주문 ≥1)
- 운영: 주문→릴리스 리드타임(목표 ≤14일), ICC 통과 축 비율, 사람 게이트 대기 중앙값, 동의 불일치 거절률, 프로브 성공률, 웹훅 실패율
- 사업: 플랜별 MRR(가정), 측정 건수, 재주문율, 해지율, D-Lab 공급 건수
- 거버넌스: break-glass 열람 0건 목표, 에이전트 금지 테이블 쓰기 시도 0, 정정 요청 처리 SLA 준수율

## 10. 리스크
| 리스크 | 대응 |
|---|---|
| aem-pdl이 두꺼워져 모놀리스가 됨 | 금지 목록(§6.3) + ADR-0001 토폴로지, 분기 리뷰 |
| 테넌트가 원자료를 요구 | 플랜 어디에도 없음, 계약서 명시, RLS |
| 공표 결과를 결제로 바꾸려는 압력 | kplacelab 편집 독립 + 공개 표본 규칙 + 사람 분리 |
| 동의 범위가 좁아 R이 안 오름 | 상품군 단위 동의(ⓩ), 재동의 흐름, 공개 자극(권리 확인) 우선 |
| 12월 측정이 플랫폼 경로 밖(스프레드시트)에서 돌아감 | Phase 0을 "UI 없이 기록 경로만"으로 축소해 반드시 경로를 태움 |
| 세 레포 개발 병목(대표 1인 + 팀) | vbti·kplacelab은 각 팀 작업팩, aem-pdl만 대표 직접 |
| 축 버전 변경 시 릴리스 호환 | 매핑 버전 테이블, 이전 릴리스 불변 |

## 11. 정할 것
⒟ 세 레포 토폴로지 확정(기본: 세 레포 + 계약) ⒠ aem-pdl Supabase 프로젝트 분리 여부(기본: 분리) ⒡ ConsentScope v1.1 재사용 열거 단위(상품군) ⒢ 플랜·가격 초기값 ⒣ 테넌트 유형 중 Phase 1에 켤 둘(기본 brand·lab) ⒤ 축 버전 승격 절차의 승인자(플랫폼 운영자 + 독립 검토자) ⒥ `$id` 네임스페이스 도메인 ⒦ D-Lab 공급 40% 규칙의 플랜 표현(Agency 공급 계약).

## 12. 반증 조건
1. Phase 0에서 12월 측정이 플랫폼 경로로 기록되지 못하면(스프레드시트로 끝나면) Phase 1을 미루고 "기록 경로"만 다시 만든다 — 플랫폼은 데이터가 지나간 뒤에만 의미가 있다.
2. Phase 2에서 활성 테넌트가 DMN·D-Lab 둘뿐이면 SaaS 플랜을 접고 내부 플랫폼으로 운영한다(API 플랜 삭제).
3. 동의 불일치 거절률이 30%를 넘으면 동의 설계가 틀린 것 — 상품군 단위 동의를 재설계한다.
4. aem-pdl 코드베이스에 평정 UI·프로브 로직이 들어오면 토폴로지 위반 — 되돌린다.

*정직 기록: 사람 리뷰어 없음, 구현·테넌트·데이터 0. 가격·원가·리드타임은 가정. vbti·kplacelab의 현재 코드는 이 문서에서 다시 확인하지 않았고 m4·affect-tier 문서 세트의 상태를 전제했다.*
