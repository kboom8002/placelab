# KPlaceLab 2.0 작업 상태 현황 (`STATUS.md`)

- **기준 커밋**: `379b37f` (KPlaceLab 2.0 작업 전 저장소 기준)
- **작업 브랜치 / 작업 위치**: `C:/Users/User/kplacelab`
- **외부 계약 참조(읽기 전용)**: `C:/Users/User/bsw` (`4063015` 확인)
- **실제 유료 LLM API 호출 / 실시간 관측 수 / 실측 비용**: `0건` / `0건` / `$0.00`
- **운영 DB 마이그레이션 / 배포 / 외부 발송 / 자가 승인**: `미적용` / `미배포` / `미발송` / `승인 보류 (HOLD)`

---

## 1. 상태 체계 구분 (기술 상태 vs 공표 상태)

- **기술 상태 (Technical State)**: `NOT_RUN` | `OFFLINE_PASS` | `LIVE_VERIFIED` | `BLOCKED`
- **공표 상태 (Publication State)**: `HOLD` | `DESCRIPTIVE` | `COMPARABLE` | `RANK_ELIGIBLE`
- **현 시점 판정**: 오프라인 도메인·원장·통계·API·UI·모의 수용 검증은 `OFFLINE_PASS` 도달, 실제 외부 연동·현장 실사·의료 법무 승인 게이트는 `BLOCKED`, 모든 프로젝트 공표 상태는 `HOLD` 유지.

---

## 2. 14개 작업 항목별 체크리스트 (`01_WORK_ORDER`)

| 작업 ID | 영역 | PRD / ADR | 오프라인 기술 상태 | LIVE / 운영 게이트 | 공표 상태 | 핵심 구현 및 검증 산출물 |
|---|---|---|---|---|---|---|
| `P01` | 시연/실측 저장·실행·화면 격리 | `FR-130`, `ADR-0042` | `OFFLINE_PASS` | `BLOCKED` (`LIVE-01`) | `HOLD` | `lib/kplacelab2/origin-guard.ts`, `lib/kbrandlab/local/{types,repository}.ts`, `app/(org)/kbrandlab/local/page.tsx` (`QA-01`, `QA-02`) |
| `P02` | CSV 입력·동결(`planSHA`)·가족 누수/중복 차단 | `FR-131`, `ADR-0042` | `OFFLINE_PASS` | `OFFLINE_PASS` (실측 대기) | `HOLD` | `lib/kplacelab2/study-freeze.ts`, `lib/gap-service/panel-resolver.ts`, `bsw-wire-translator.ts` (`QA-03`, `QA-04`) |
| `P03` | 비동기 실행·원자적 예산 예약·재시도·크래시 복구 | `FR-132`, `ADR-0042` | `OFFLINE_PASS` | `BLOCKED` (`LIVE-01`) | `HOLD` | `lib/kplacelab2/execution-engine.ts`, `lib/kbrandlab/measurement/slot-manager.ts`, `app/api/v1/probes/route.ts`, `supabase/migrations/20261218000001_kplacelab_2_0_core.sql` (`QA-05`..`QA-08`) |
| `P04` | 언어(`ko/en/ja/zh-Hans`)·어댑터 중립성·인용 3분리 | `FR-133`, `ADR-0042` | `OFFLINE_PASS` | `BLOCKED` (`LIVE-01`) | `HOLD` | `lib/kplacelab2/{language-registry,provider-registry}.ts`, `lib/kbrandlab/adapters/{openai,gemini-sg}.ts`, `lib/measurement/{collector-websearch,provider-bridge}.ts` (`QA-09`, `QA-10`) |
| `P05` | 채택 단일 진실원천(`attemptNo`)·바이트 재해시·5단 출처 | `FR-134`, `ADR-0042` | `OFFLINE_PASS` | `BLOCKED` (`LIVE-01`, `LIVE-02`) | `HOLD` | `lib/gap-service/x03-reconciler.ts`, `lib/kplacelab2/adoption-and-provenance.ts`, `lib/jeongdap/source-stages.ts` (`QA-11`..`QA-14`, `G01`..`G16`) |
| `P06` | 시점 정본(`valid_from`/`valid_to`)·블라인드 이중 평정 | `FR-135`, `ADR-0042` | `OFFLINE_PASS` | `BLOCKED` (`LIVE-03`) | `HOLD` | `lib/kplacelab2/facts-and-review.ts`, `lib/auth/{roles,route-policy}.ts` (`QA-15`, `QA-16`) |
| `P07` | 층화·동일집락 결합·군집 부트스트랩·BH FDR 통계 엔진 | `FR-136`, `ADR-0042` | `OFFLINE_PASS` | `OFFLINE_PASS` | `HOLD` | `lib/jeongdap/stats.ts`, `lib/kplacelab2/stats-engine.ts` (`QA-17`..`QA-19`, `baseline.mjs`) |
| `M01` | 의료 비공개 검수·추천/순위/비교 차단·법무 가드 | `FR-137`, `ADR-0042` | `OFFLINE_PASS` | `BLOCKED` (`LIVE-04`) | `HOLD` | `lib/governance/medical-policy.ts`, `app/api/kbrandlab/local/scan/route.ts`, `docs/KPlaceLab_2_0_Evidence/decision_M_medical.json` (`QA-38`, `QA-39`) |
| `A01` | 디스패치 K-STAR 12종·한영 중복 `D`·`DAV-1` 대조 | `FR-138`, `ADR-0042` | `OFFLINE_PASS` | `BLOCKED` (`LIVE-01`, `LIVE-02`) | `HOLD` | `lib/kplacelab2/verticals/star.ts`, `lib/kplacelab2/dav1-exchange.ts`, `docs/KPlaceLab_2_0_Evidence/decision_A_star.json` (`QA-20`..`QA-22`, `G01`..`G16`) |
| `B01` | K-BEAUTY 3카테고리 6지표(`B01`~`B06`)·한국어 부정 어간·고객 납품 분리 | `FR-139`, `ADR-0042` | `OFFLINE_PASS` | `BLOCKED` (`LIVE-01`) | `HOLD` | `lib/kplacelab2/verticals/beauty.ts`, `docs/KPlaceLab_2_0_Evidence/decision_B_beauty.json` (`QA-23`..`QA-30`) |
| `C01` | 제주 사계 K-PLACE 6지표(`C01`~`C06`)·다경유 일정 판정·역할 분리 | `FR-140`, `ADR-0042` | `OFFLINE_PASS` | `BLOCKED` (`LIVE-01`, `LIVE-03`) | `HOLD` | `lib/kplacelab2/verticals/place.ts`, `docs/KPlaceLab_2_0_Evidence/decision_C_place.json` (`QA-31`..`QA-37`) |
| `P08` | 원장 재계산 스냅샷 봉인·이중 승인·allowlist 내보내기 | `FR-141`, `ADR-0042` | `OFFLINE_PASS` | `BLOCKED` (사람 이중 승인 대기) | `HOLD` | `lib/kplacelab2/exports.ts`, `lib/kbrandlab/reports/templates.ts`, `app/api/kbrandlab/v2/studies/[id]/exports/route.ts` (`QA-40`..`QA-42`) |
| `P09` | BSW 반환 패키지·DiD/교란/평행추세 재측정·스냅샷 철회·지역 복제 | `FR-142`, `ADR-0042` | `OFFLINE_PASS` | `BLOCKED` (`LIVE-02`) | `HOLD` | `lib/kplacelab2/remeasurement.ts`, `app/api/kbrandlab/v2/studies/[id]/remeasure/route.ts` (`QA-43`, `QA-44`) |
| `P10` | 전수 워크벤치 UI(KO/EN/JA)·비상 중지(Kill-Switch)·알림·런북 | `FR-143`, `ADR-0042` | `OFFLINE_PASS` | `OFFLINE_PASS` | `HOLD` | `components/kplacelab2/KPlaceLab2Workbench.tsx`, `app/(org)/kbrandlab/v2/page.tsx`, `lib/kplacelab2/{ops-governance,ui-i18n,route-handlers}.ts`, `app/api/ops/kplacelab2/route.ts` (`QA-45`, `QA-46`) |

---

## 3. BLOCKED (실시간·현장·승인 대기) 항목 목록

| 게이트 ID | 대상 범위 | 현재 상태 | 차단 사유 | 해제 조건 |
|---|---|---|---|---|
| `LIVE-01` | `P01`, `P03`, `P04`, `P05`, `A01`, `B01`, `C01` | `BLOCKED` | 비공개 파일럿 환경에서의 실 API 키·실시간 예산 승인 미집행 (합성/대역으로 대체 불가) | 승인된 비공개 환경에서 예산 한도·대상 고정 후 **2문항 왕복 파일럿** 실행 및 SHA-256 원문 증거 확보 |
| `LIVE-02` | `P05`, `A01`, `P09` | `BLOCKED` | `C:/Users/User/bsw`(`4063015`)과의 실데이터 송수신 및 BSW 측 `adoptionMode` / `runMode` 계약 정렬 미완료 | BSW 측 `first_valid` 채택 및 `natural_discovery` 중립 모드 적용 확인 후 양측 패킷 대조 통과 |
| `LIVE-03` | `P06`, `C01` | `BLOCKED` | 제주 사계 현장 답사(운영시간·입장마감·주차 제한·도보 시간) 실측 담당자 서명 및 만료일 기록 미입력 | 현장 조사 담당자·서명·유효만료일 입력 및 외부 `audit` 블라인드 검증 |
| `LIVE-04` | `M01` | `BLOCKED` | 의료 광고/품질 검수 정책의 법무·운영 책임자 서면 승인 및 비공개 접근 제어 환경 확정 미완료 | `decision_M_medical.json` 이중 승인(`dmnReviewer`, `deskReviewer`) 및 법무 서명 완료 |

---

## 4. 작업 ID별 재현 절차

- **공통 스키마 및 베이스라인 검증**:
  - `python docs/KPlaceLab_2_0_Repo_Kit_KO/qa/verify.py --schema`
  - `node --experimental-strip-types docs/KPlaceLab_2_0_Repo_Kit_KO/qa/baseline.mjs`
- **KPlaceLab 2.0 회귀·46종 수용·DAV-1 G01~16·API/마이그레이션·UI 검증**:
  - `pnpm test:kplacelab2` (`tests/kplacelab2/run-all.ts` 실행: `baseline-regression`, `acceptance-qa01-46`, `dav1-golden-g01-16`, `api-and-migration`, `ui-contract`)
- **공공 지자체(모두의 정답노트) 및 K-BrandLab 기존 회귀 검증**:
  - `pnpm test:invariants`
  - `pnpm test:kbrandlab`
- **타입 검사 및 프로덕션 빌드**:
  - `npx tsc --noEmit`
  - `pnpm build`
