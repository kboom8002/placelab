# KPlaceLab 2.0 인계 문서 (`HANDOFF.md`)

---

## 연구 ID / 커밋 / 실행 시각 / 환경 / 원장 판본 / 비용 / 책임자

- **연구 ID**: `KPlaceLab 2.0` (`A01` 디스패치 K-STAR · `B01` K-BEAUTY · `C01` 제주 사계 K-PLACE · `M01` 의료 비공개 검수)
- **기준 커밋**: `379b37f` (KPlaceLab 2.0 구현 전 기준 커밋; BSW 참조 저장소 `C:/Users/User/bsw` @ `4063015` 읽기 전용 대조)
- **인계 작성 일시**: `2026-12-18` (UTC/KST 기준 작업 세션 기록, 오프라인 검증 완료 시점)
- **실행 환경**: Windows, Node.js v24 (`--experimental-strip-types`), pnpm / tsx, Python (`jsonschema` 검증 지원), Next.js 14.2.35 (로컬 오프라인 검증 — 운영 DB 미적용, 미배포)
- **원장 판본**: `KPL2-LEDGER-2.0` / `KPL2-STATS-1.0` / `DAV-1` (`dav1` 계약 보존)
- **실측 외부 API 호출 수 / 관측 수 / 비용**: `0건` / `0건` / `$0.00` (유료 LLM API 미호출, 합성/픽스처 기반 오프라인 검증만 수행)
- **책임자 / 검수 서명**: **미서명** (`dmnReviewer: null`, `deskReviewer: null`, `UNAPPROVED_PENDING_HUMAN_REVIEW` — 자가 승인 금지)

---

## 작업별 변경 파일과 QA ID / 명령 / 종료 코드 / 수정 전후 / 증거 링크

| 작업 | QA ID | 주요 변경/생성 파일 | 검증 명령 / 종료 코드 | 수정 전후 요약 | 증거 파일 링크 |
|---|---|---|---|---|---|
| `P01` | `QA-01`, `QA-02` | `lib/kplacelab2/origin-guard.ts`, `lib/kbrandlab/local/{types,repository}.ts`, `app/(org)/kbrandlab/local/page.tsx`, `app/(org)/kbrandlab/{page,measurement/page,questions/page,canonical/page}.tsx` | `pnpm test:kplacelab2` (exit 0) | 시연/초안이 실측 날짜·실행 완료로 위장되던 UI(`setTimeout` 가짜 완료, CleanBottle 고정값) 및 혼입 허용 결함을 `OriginIsolationError`·`unmeasured` 격리로 차단 | [`acceptance.csv`](file:///C:/Users/User/kplacelab/docs/KPlaceLab_2_0_Evidence/acceptance.csv), [`acceptance-qa01-46.test.ts`](file:///C:/Users/User/kplacelab/tests/kplacelab2/acceptance-qa01-46.test.ts) |
| `P02` | `QA-03`, `QA-04` | `lib/kplacelab2/study-freeze.ts`, `lib/gap-service/panel-resolver.ts`, `lib/gap-service/bsw-wire-translator.ts` | `pnpm test:kplacelab2` (exit 0) | CSV 4종 파서 + `planSHA` 멱등 동결 + 번역/동일 질문군 누출(`FamilyLeakageError`) 및 동일 논리 튜플 중복 슬롯(`DuplicateSlotPlanError`) 차단 | [`study-freeze.ts`](file:///C:/Users/User/kplacelab/lib/kplacelab2/study-freeze.ts) |
| `P03` | `QA-05`..`QA-08` | `lib/kplacelab2/execution-engine.ts`, `lib/kbrandlab/measurement/slot-manager.ts`, `lib/gap-service/index.ts`, `app/api/v1/probes/route.ts`, `supabase/migrations/20261218000001_kplacelab_2_0_core.sql` | `pnpm test:kplacelab2` (exit 0) | 미등록 단가 거부(`UnknownPricingError`), `202` 비동기 대기열, 원자적 예산 잠금(`AtomicBudgetLedger` + DB `kpl2_reserve_budget`), `decline` 비재시도, `429/5xx` 최대 2회 재시도 및 크래시 복구 구현 | [`execution-engine.ts`](file:///C:/Users/User/kplacelab/lib/kplacelab2/execution-engine.ts) |
| `P04` | `QA-09`, `QA-10` | `lib/kplacelab2/{language-registry,provider-registry}.ts`, `lib/kbrandlab/questions/probe-builder.ts`, `lib/kbrandlab/adapters/{types,openai,gemini-sg}.ts`, `lib/measurement/{collector-websearch,provider-bridge}.ts`, `lib/types/measurement-spec.ts` | `pnpm test:kplacelab2` (exit 0) | `ko/en/ja/zh-Hans` 등록, 한글 잔존/별칭 사전 린트 차단, 중복 공급자 클론 차단, `neutralMode`(시스템 프롬프트·기본 브랜드 배제), 검색/본문/표시 인용 3분리, 모델 드리프트 층화 | [`language-registry.ts`](file:///C:/Users/User/kplacelab/lib/kplacelab2/language-registry.ts), [`provider-registry.ts`](file:///C:/Users/User/kplacelab/lib/kplacelab2/provider-registry.ts) |
| `P05` | `QA-11`..`QA-14` | `lib/gap-service/x03-reconciler.ts`, `lib/kplacelab2/adoption-and-provenance.ts`, `lib/jeongdap/source-stages.ts` | `node --experimental-strip-types docs/KPlaceLab_2_0_Repo_Kit_KO/qa/baseline.mjs` (exit 0), `pnpm test:kplacelab2` (exit 0) | **수정 전**: `adopted=false` 미거부, `evidenceRef=null` 미거부, `deliveryId` 해시 충돌 및 중복 슬롯 미검출. **수정 후**: 최소 유효 `attemptNo` 단일 채택, 바이트 SHA-256 재해시 검증, 5단 출처 및 표시 인용 0 시 지지 집계 금지 | [`x03-reconciler.ts`](file:///C:/Users/User/kplacelab/lib/gap-service/x03-reconciler.ts), [`adoption-and-provenance.ts`](file:///C:/Users/User/kplacelab/lib/kplacelab2/adoption-and-provenance.ts) |
| `P06` | `QA-15`, `QA-16` | `lib/kplacelab2/facts-and-review.ts`, `lib/auth/{roles,route-policy}.ts` | `pnpm test:kplacelab2`, `pnpm test:invariants` (exit 0) | `valid_from`/`valid_to` 시점 정본 및 정본 철회 시 의존 셀만 선택적 보류(`FactWithdrawal`), `rater_independent`/`adjudicator` 역할 분리 및 타 평정자/정답 열람 차단(`BlindAccessDeniedError`) | [`facts-and-review.ts`](file:///C:/Users/User/kplacelab/lib/kplacelab2/facts-and-review.ts) |
| `P07` | `QA-17`..`QA-19` | `lib/jeongdap/stats.ts`, `lib/kplacelab2/stats-engine.ts`, `tests/invariants/e2e-golden-scenarios.test.ts` | `baseline.mjs` (exit 0), Python `jsonschema` (4/4 PASS) | **수정 전**: 동일 `clusterId` 10행 미병합, 빈 표본 분모 오류, `[9/10, 0/1]` 원시 비율(`0.8182`) 반환. **수정 후**: 동일 `clusterId` 병합, 빈 표본 `null`, 기본 `equal_cluster` 평균(`0.45`) + `rawPoint` 병기, 층화 부트스트랩·BH FDR 구현 | [`stats.ts`](file:///C:/Users/User/kplacelab/lib/jeongdap/stats.ts), [`stats-engine.ts`](file:///C:/Users/User/kplacelab/lib/kplacelab2/stats-engine.ts) |
| `M01` | `QA-38`, `QA-39` | `lib/governance/medical-policy.ts`, `app/api/kbrandlab/local/scan/route.ts`, `docs/KPlaceLab_2_0_Evidence/decision_M_medical.json` | `pnpm test:kplacelab2` (exit 0) | 의료기관 순위/추천/비교 우회 요청(`action=rank`) 403 차단, 개인 질환·치료 결과 질문 수집 차단 및 `MedicalPolicyError` 기록, 비공개 전용 유지 | [`medical-policy.ts`](file:///C:/Users/User/kplacelab/lib/governance/medical-policy.ts), [`decision_M_medical.json`](file:///C:/Users/User/kplacelab/docs/KPlaceLab_2_0_Evidence/decision_M_medical.json) |
| `A01` | `QA-20`..`QA-22` | `lib/kplacelab2/verticals/star.ts`, `lib/kplacelab2/dav1-exchange.ts`, `docs/KPlaceLab_2_0_Evidence/decision_A_star.json` | `pnpm test:kplacelab2` (exit 0), `verify.py --schema` (exit 0) | K-STAR 12종 차트 계산, 신인 엄격 `<24`개월 필터, 한영 중복 `D` BigInt 유리수(`G14`: `129,290/1,500,625`), `DAV-1 G01~G16` 전수 일치 | [`star.ts`](file:///C:/Users/User/kplacelab/lib/kplacelab2/verticals/star.ts), [`dav1-golden-g01-16.test.ts`](file:///C:/Users/User/kplacelab/tests/kplacelab2/dav1-golden-g01-16.test.ts) |
| `B01` | `QA-23`..`QA-30` | `lib/kplacelab2/verticals/beauty.ts`, `docs/KPlaceLab_2_0_Evidence/decision_B_beauty.json` | `pnpm test:kplacelab2` (exit 0) | 3카테고리(`moisturizer`/`sunscreen`/`cleanser`) 6지표(`B01`~`B06`), 한국어 부정 어간(`지 않`, `않고`, `무거` 등) 처리, 국가/용량/판본 정합, 품절 분리, 테넌트 격리 리포트 | [`beauty.ts`](file:///C:/Users/User/kplacelab/lib/kplacelab2/verticals/beauty.ts), [`decision_B_beauty.json`](file:///C:/Users/User/kplacelab/docs/KPlaceLab_2_0_Evidence/decision_B_beauty.json) |
| `C01` | `QA-31`..`QA-37` | `lib/kplacelab2/verticals/place.ts`, `docs/KPlaceLab_2_0_Evidence/decision_C_place.json` | `pnpm test:kplacelab2` (exit 0) | 사계 코호트 격리(QTT `45m`/`80m`/37미정합 분리), 역할 분리 현장 정본, 정적 주차 허가에서 실시간 잔여면 추론 금지, `C01`~`C06` 및 다경유 일정(필수 실패 > 보류) 판정 | [`place.ts`](file:///C:/Users/User/kplacelab/lib/kplacelab2/verticals/place.ts), [`decision_C_place.json`](file:///C:/Users/User/kplacelab/docs/KPlaceLab_2_0_Evidence/decision_C_place.json) |
| `P08` | `QA-40`..`QA-42` | `lib/kplacelab2/exports.ts`, `lib/kbrandlab/reports/templates.ts`, `app/api/kbrandlab/v2/studies/[id]/exports/route.ts` | `pnpm test:kplacelab2` (exit 0) | 스냅샷 봉인 및 원장 독립 재계산 일치(`verifySnapshotMatchesLedger`), 운영자의 데스크 검수자 대행 차단, `HOLD` 공개 출력 차단, `public`/`client`/`audit` allowlist 필터링 | [`exports.ts`](file:///C:/Users/User/kplacelab/lib/kplacelab2/exports.ts) |
| `P09` | `QA-43`, `QA-44` | `lib/kplacelab2/remeasurement.ts`, `app/api/kbrandlab/v2/studies/[id]/remeasure/route.ts` | `pnpm test:kplacelab2` (exit 0) | BSW 반환 패키지, DiD(+19%p vs +6%p) + 교란(`adSpend`/`modelDrift`) + 평행추세 검사, 스냅샷 철회(`retractSnapshot`), 영토 복제 시 관측 0/HOLD 리셋 | [`remeasurement.ts`](file:///C:/Users/User/kplacelab/lib/kplacelab2/remeasurement.ts) |
| `P10` | `QA-45`, `QA-46` | `components/kplacelab2/KPlaceLab2Workbench.tsx`, `app/(org)/kbrandlab/v2/page.tsx`, `lib/kplacelab2/{ops-governance,ui-i18n,route-handlers,store,api-auth}.ts`, `app/api/ops/kplacelab2/route.ts`, `app/api/kbrandlab/v2/studies/**` | `pnpm test:kplacelab2` (exit 0), `npx tsc --noEmit` (exit 0) | KO/EN/JA 워크벤치 UI(9단계/원천 격리 배지/예산·승인·철회 제어), Kill-Switch(`kill_all`/`kill_study`/`kill_provider`), 9개 HTTP API 경로 및 fail-closed RBAC | [`KPlaceLab2Workbench.tsx`](file:///C:/Users/User/kplacelab/components/kplacelab2/KPlaceLab2Workbench.tsx), [`ops-governance.ts`](file:///C:/Users/User/kplacelab/lib/kplacelab2/ops-governance.ts) |

---

## 독립 질문군 / 호출 수 / 재시도 / 기술 실패 / 채택 / 판정 보류 / 누락 경계

- **실측(LIVE) 집계**: `독립 질문군 0` / `실제 외부 호출 0` / `재시도 0` / `기술 실패 0` / `채택 0` / `판정 보류 N/A` / `누락 경계 N/A` (유료 실 API 미연결)
- **오프라인 회귀/픽스처 검증 기준 (`verify.py --schema` + `dav1` + `qa/acceptance.csv`)**:
  - `verify.py --schema` Mock 시나리오: `8 planned, 9 attempts, 7 valid`, 출처 요약 `5 / 5 / 2`, 부정 대조군 `6 negative controls`, 공표 상태 `HOLD`
  - `DAV-1 G01~G16`: 16개 골든 시나리오 전수 통과 (`G08` 1회 실패 시나리오에서 최소 유효 `attemptNo` 채택·경고 확인, `G14` 정밀 분수 `129,290 / 1,500,625` 일치)
  - `qa/acceptance.csv` 46개 경계 시나리오(`QA-01`..`QA-46`): `46/46 OFFLINE_PASS`

---

## DMN 재계산과 BSW 재계산의 차이 / 모델 및 버전 변화 / 외부 검증 미완 사항

- **BSW(`C:/Users/User/bsw` @ `4063015`) 읽기 전용 계약 대조 결과 (코드 미수정)**:
  1. `bsw/lib/atlas/adapters/kplacelab-adapter.ts`: `reconcileObservations` 가 `adoptionMode` 기본값을 `'last_valid'` 로 두고 있으며 `terminal === 'completed'` 일 때 `evidenceRef` 존재 여부 중심으로 채택한다. 반면 DMN KPlaceLab 2.0(`lib/kplacelab2/adoption-and-provenance.ts`, `lib/gap-service/x03-reconciler.ts`, `DAV-1`)은 **`first_valid`(가장 이른 유효 `attemptNo`)** 채택과 **`payloadHash` 바이트 SHA-256 재해시** 검증, `deliveryId` 충돌 격리를 필수로 요구한다.
  2. `bsw/lib/observatory/harness/eval-harness.ts`: `runMode` 기본값이 `'explicit_brand'` 이며 `runMode === 'natural_discovery'` 일 때만 중립 프롬프트로 전환한다. DMN KPlaceLab 2.0(`P04`)의 자연 탐색(비유도) 패널은 반드시 `neutralMode` 를 기본 강제하며 브랜드 힌트 혼입 시 `B01` 자연 패널에서 격리(`QA-26`)한다.
- **모델 및 버전 변화**:
  - `P04` / `stats-engine.ts` 에서 요청 모델과 응답 실제 모델 불일치 시(`requestedModel !== resolvedModel`) 동일 층 합산을 금지하고 별도 `driftStratum` 으로 격리한다(`QA-10`).
- **외부 검증 미완 사항**:
  - `LIVE-01`: 승인된 비공개 파일럿 환경에서 실 API 키 기반 2문항 왕복 및 원문 SHA-256 저장 검증 미실행.
  - `LIVE-02`: BSW(`bsw`)와의 실제 Wire 송수신 및 양측 `adoptionMode = 'first_valid'`·`runMode = 'natural_discovery'` 동기화 미완료.
  - `LIVE-03`: 제주 사계 현장 답사(운영시간·입장마감·주차 제한·도보 거리) 물리 실측 미실행.
  - `LIVE-04`: 의료 비공개 검수 정책에 대한 법무/운영 책임자 서면 승인 미완료.

---

## A 기사 후보 문장과 수치별 증거 / B 오류·조치·재측정일 / C 현장 책임자·만료 / M 비공개 여부

- **A (`A01` 디스패치 K-STAR)**:
  - 기술 상태: `OFFLINE_PASS` (실측 `BLOCKED`), 공표 상태: `HOLD`
  - **기사 후보 문장 발췌 차단**: 실 API 관측 0건이므로 **공표용 기사 후보 문장 없음(금지)**. 오프라인에서는 12종 차트 산식, `<24`개월 신인 필터(`QA-22`), 한영 중복 `D` (`G14 = 129,290 / 1,500,625`), 이전 기사 제외로 1위 변경 시 순위 보류(`QA-21`) 검증만 완료.
  - 참조: [`decision_A_star.json`](file:///C:/Users/User/kplacelab/docs/KPlaceLab_2_0_Evidence/decision_A_star.json)
- **B (`B01` K-BEAUTY 3카테고리 6지표)**:
  - 기술 상태: `OFFLINE_PASS` (실측 `BLOCKED`), 공표 상태: `HOLD`
  - **오류·조치·재측정일**: 픽스처 대조에서 한국어 부정 표현("제형이 가볍지 않다") 오분류 방지용 부정 어간 게이트(`QA-27`), 브랜드 중복 추천 상한 1회(`QA-23`), 비추천 거절의 `추천 0` 처리(`QA-25`), 공식 제품 외 구매링크 2차 검사(`QA-29`), 품절 vs 경로 성공 분리(`QA-30`) 구현. 첫 고객 유료/실측 납품 및 재측정일은 **실측 파일럿(`LIVE-01`) 통과 후 확정 예정(`TBD`)**.
  - 참조: [`decision_B_beauty.json`](file:///C:/Users/User/kplacelab/docs/KPlaceLab_2_0_Evidence/decision_B_beauty.json)
- **C (`C01` 제주 사계 K-PLACE 6지표)**:
  - 기술 상태: `OFFLINE_PASS` (실측 `BLOCKED`), 공표 상태: `HOLD`
  - **현장 책임자·만료**: 현장 조사 책임자 `미지정(UNASSIGNED)`, 현장 정본 유효만료일 `미설정(UNVERIFIED — LIVE-03 대기)`. 동명 타 지점 분리(`QA-31`), 정적 주차 허가 기반 현재 가용 추론 금지(`QA-32`), 도보 45m 경계(`QA-33`), 주문 마감 30분 경과(`QA-34`), 다경유 일정 필수 실패 판정(`QA-36`) 로직만 오프라인 검증.
  - 참조: [`decision_C_place.json`](file:///C:/Users/User/kplacelab/docs/KPlaceLab_2_0_Evidence/decision_C_place.json)
- **M (`M01` 의료 비공개 검수)**:
  - 기술 상태: `OFFLINE_PASS` (실측/법무 승인 `BLOCKED`), 공표 상태: `HOLD`
  - **비공개 여부**: **엄격 비공개(`PRIVATE_AUDIT_ONLY`)**. `/api/kbrandlab/local/scan` 우회 순위 요청(`action=rank`) 403 차단(`QA-38`) 및 개인 질환·치료 결과 질문 수집 차단(`QA-39`) 확인. 공개 내보내기·순위표·권유 문구 전부 차단 유지.
  - 참조: [`decision_M_medical.json`](file:///C:/Users/User/kplacelab/docs/KPlaceLab_2_0_Evidence/decision_M_medical.json)

---

## 실행 중단과 복구 결과 / 미해결 결함 / 다음 실행 조건 / 서명과 정정일

- **실행 중단과 복구 결과**:
  - `execution-engine.ts` 크래시 재개 테스트(`QA-05`~`QA-08`): `202` 대기열 등록 후 1/2 슬롯 시점 강제 중단 → 재개 시 이미 확정된 슬롯을 중복 과금/재실행하지 않고 잔여 슬롯만 완료, `decline` 은 재시도 없이 확정, `429` 2회 후 3번째 시도에서 1건만 채택 확인.
  - `OpsKillSwitchController`(`QA-46`): 실행 중 플래그 OFF 시 즉시 신규 디스패치/청구 중단 및 안전 전이 확인.
- **미해결 결함 / 남은 차단 조건**:
  - 코드상 알려진 `baseline.mjs` 및 `QA-01~46` 오프라인 결함은 **0건**.
  - 단, 위 `LIVE-01` ~ `LIVE-04` 외부 조건(실 키 2문항 왕복, BSW 계약 동기화 및 실송수신, 제주 사계 현장 실사, 의료 법무 승인) 및 사람 이중 승인 미완료로 인해 운영 공표/납품 불가(`HOLD`).
- **다음 실행 조건 (실측 개시 전 필수 선행)**:
  1. 운영/보안 책임자가 비공개 파일럿 환경(`NODE_ENV` 격리 저장소, 유료 API 키, 비용 상한, 대상 2문항)을 서면 승인하고 마이그레이션 `20261218000001_kplacelab_2_0_core.sql` 을 스테이징/비공개 DB에 적용한다.
  2. BSW 측과 `adoptionMode: 'first_valid'` 및 `runMode: 'natural_discovery'` 계약 일치를 확인한다.
  3. 승인된 2문항 왕복을 실행해 원문 SHA-256·`attemptNo=1` 채택·원장-리포트 100% 일치를 검증한 뒤 본조사 범위를 검토한다.
- **서명과 정정일**:
  - DMN 검수자(`dmnReviewer`): `미서명 (null)`
  - 데스크 검수자(`deskReviewer`): `미서명 (null)`
  - 정정 기준일: `2026-12-18` (실측 데이터 유입 시 스냅샷 재봉인 및 정정 이력 갱신 필수)
