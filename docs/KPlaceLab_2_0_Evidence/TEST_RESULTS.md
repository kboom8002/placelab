# KPlaceLab 2.0 테스트 및 검증 결과 보고서 (`TEST_RESULTS.md`)

- **대상 저장소**: `C:/Users/User/kplacelab` (기준 커밋 `379b37f` 이후 구현)
- **오프라인 검증 상태**: 전 스위트 통과 (`OFFLINE_PASS`)
- **실측(LIVE) / 공표 상태**: `LIVE_VERIFIED = 0` (`BLOCKED`) / 공표 상태 `HOLD` / 실 외부 API 호출 `0건` / 실측 비용 `$0.00`
- **자가 승인 여부**: 없음 (`reviewer = UNAPPROVED_PENDING_HUMAN_REVIEW`, `dmnReviewer = null`, `deskReviewer = null`)

---

## 1. 전체 검증 명령 및 종료 코드 요약

| # | 검증 항목 | 실행 명령 | 종료 코드 | 관측 결과 요약 | 비고 |
|---|---|---|---|---|---|
| 1 | 스키마 및 정적 계약 검증 | `python docs/KPlaceLab_2_0_Repo_Kit_KO/qa/verify.py --schema` | `0` | `PASS mock only \| 8 planned 9 attempts 7 valid \| 5 5 2 \| 6 negative controls \| release HOLD` · `PASS reference only \| 46 product cases NOT_RUN \| no API \| HOLD` | `jsonschema` 사용 가능 확인 포함 |
| 2 | 베이스라인 회귀 (`P05`, `P07`) | `node --experimental-strip-types docs/KPlaceLab_2_0_Repo_Kit_KO/qa/baseline.mjs` | `0` | 8/8 `OK` (`normal`, `replay`, `duplicate`, `unadopted`, `noEvidence`, `unsupported`, `same-family`, `empty`), `Legacy per-call result 0.45 KPL2 equal-family target 0.45`, `REVIEW REQUIRED 0` | 수정 전 6건 RED → 수정 후 0건 |
| 3 | KPlaceLab 2.0 종합 스위트 | `pnpm test:kplacelab2` | `0` | 5/5 스위트 통과 (`baseline-regression`, `acceptance QA-01~46`, `DAV-1 G01~16`, `API · RBAC · SQL`, `UI 계약`) | 세부 증적 [`acceptance.csv`](file:///C:/Users/User/kplacelab/docs/KPlaceLab_2_0_Evidence/acceptance.csv) |
| 4 | 모두의 정답노트 절대 불변식 | `pnpm test:invariants` | `0` | 총 25개 테스트 중 통과 25개, 실패 0개 (`INV-1~18`, `SEC-0`, `E2E-GOLDEN`, `ADR-0025~0041`, `BSW Preflight v1`) | 기존 공공/지자체 규칙 100% 보존 |
| 5 | K-Brand Lab 기존 회귀 | `pnpm test:kbrandlab` | `0` | PRD v3 §16.4 지표 검수·질문 여정·슬롯/예산 제어 3/3 스위트 통과 | 기존 기능 무손상 |
| 6 | TypeScript 타입 검사 | `npx tsc --noEmit` | `0` | 오류 0건 | Strict TS 통과 |
| 7 | Next.js 프로덕션 빌드 | `pnpm build` | `0` | 98개 정적 페이지 및 `/kbrandlab/v2`, `/api/kbrandlab/v2/**`, `/api/ops/kplacelab2` 빌드 완료 | 미배포 상태 |
| 8 | `KPL2-1` 패킷 JSON 스키마 대조 | Python `jsonschema` (`docs/KPlaceLab_2_0_Repo_Kit_KO/contracts/packet.schema.json`) | `0` | `PASS jsonschema packet validation 4/4` (`A/B/C/M` 계층 패킷 생성·검증) | `lib/kplacelab2/stats-engine.ts` 검증 |

---

## 2. 베이스라인(`baseline.mjs`) 수정 전후 비교

| 케이스 / 항목 | 수정 전 (Baseline RED) | 수정 후 (`x03-reconciler.ts`, `stats.ts`) | 검증 결과 |
|---|---|---|---|
| `duplicate` (중복 슬롯·논리 튜플) | 기존 구현이 중복 채택을 허용하거나 검토 대상으로 분류 | `DuplicateSlotPlanError` / 격리 처리 (`T:0, N:0, C:0, Mc:0`) | `OK` (`REVIEW REQUIRED 0`) |
| `unadopted` (`adopted === false`) | 비채택 응답이 근거 건수로 혼입 위험 | `UnadoptedAttemptError` / 채택 제외 (`T:1, N:0, C:0, Mc:0`) | `OK` (`REVIEW REQUIRED 0`) |
| `noEvidence` (`evidenceRef === null`) | 근거 없는 항목 처리 미흡 | `MissingEvidenceError` / 채택 거부 (`T:1, N:0, C:0, Mc:0`) | `OK` (`REVIEW REQUIRED 0`) |
| `same-family` (동일 `clusterId` 10행 등) | 동일 군집 행 미병합 및 1군집 표본 처리 오류 | 동일 `clusterId` 병합 (`clusterCount: 1, observationCount: 30, point: 0.5`) | `OK` |
| `empty` (빈 표본 `0/0`) | `0/0` 분모에서 수치 붕괴 또는 `0` 반환 위험 | `point: null, lower: null, upper: null` 반환 | `OK` |
| `9/10` + `0/1` 불균형 집락 | 원시 비율 `0.8182`만 단독 노출 | 기본 `equal_cluster` 평균 `0.45` 반환 + `rawPoint: 0.8182` 병기 | `0.45 == 0.45` 일치 |

---

## 3. `QA-01 ~ QA-46` 수용 검증 요약

- 전체 46건(`P01`~`P10`, `M01`, `A01`, `B01`, `C01`)을 `tests/kplacelab2/acceptance-qa01-46.test.ts` 로 실행해 `46/46 OFFLINE_PASS` 를 확인했다.
- 전체 케이스별 입력·기대 결과·상태·증거 경로·검수자 표기는 [`docs/KPlaceLab_2_0_Evidence/acceptance.csv`](file:///C:/Users/User/kplacelab/docs/KPlaceLab_2_0_Evidence/acceptance.csv) (헤더 포함 47행, 전 행 `reviewer = UNAPPROVED_PENDING_HUMAN_REVIEW`)에 기록했다.

---

## 4. `DAV-1 G01 ~ G16` 골든 검증 표

- **테스트 파일**: [`tests/kplacelab2/dav1-golden-g01-16.test.ts`](file:///C:/Users/User/kplacelab/tests/kplacelab2/dav1-golden-g01-16.test.ts)
- **실행 명령**: `pnpm test:kplacelab2` (`exit 0`)
- **추가 검증**: `dav1/fixture` 왕복 (`8 planned, 9 attempts, 7 valid`) 및 6종 음성 대조군(`duplicate`, `unadopted`, `hash`, `foreign`, `altered`, `double`) 예외 검증 통과.

| 골든 ID | 기술 상태 | 검증 내용 (실측 `OFFLINE_PASS`) |
|---|---|---|
| `G01` | `OFFLINE_PASS` | Translation family leakage & synthetic public export blocked |
| `G02` | `OFFLINE_PASS` | Idempotent replay & DAV-1 6 negative controls verified |
| `G03` | `OFFLINE_PASS` | AV01 unique 1-count + planted entity exclusion |
| `G04` | `OFFLINE_PASS` | AV02-04 A A B E -> A=1, B=1, E=0, first=A, rookie=false |
| `G05` | `OFFLINE_PASS` | AV05 negated creation excluded from positive attributes |
| `G06` | `OFFLINE_PASS` | AV06 domestic->global mismatch & wear-only rejected |
| `G07` | `OFFLINE_PASS` | AV07 date swap fail & source conflict pending |
| `G08` | `OFFLINE_PASS` | AV08 (0, 6]h confirmed@12h + right-censored |
| `G09` | `OFFLINE_PASS` | AV09 displayed without primary origin -> fail |
| `G10` | `OFFLINE_PASS` | AV10 date mismatch fail & photojournalist gate pending |
| `G11` | `OFFLINE_PASS` | AV11 first fan-edit link fails even if second exists |
| `G12` | `OFFLINE_PASS` | AV12 session mismatch fail, missing route ineligible, sold-out route pass |
| `G13` | `OFFLINE_PASS` | KO/EN overlap D = 100/3 %p exact fraction & decline bundle denominator |
| `G14` | `OFFLINE_PASS` | Combinatorial exact check 129,290 / 1,500,625 |
| `G15` | `OFFLINE_PASS` | Single-category kappa=null with exactAgreement=1, n=2 |
| `G16` | `OFFLINE_PASS` | Sensitivity leader flip holds rank & ops cannot impersonate desk_reviewer |

---

## 5. 실시간/운영 격리 원칙 확인

- 본 보고서의 모든 통과 기록은 **오프라인 구현·회귀·대역/픽스처 검증(`OFFLINE_PASS`)** 에 한정된다.
- 실제 외부 유료 API 응답·BSW 실연동·제주 사계 현장 실사·의료 법무 서면 승인(`LIVE-01`~`LIVE-04`)은 모두 `BLOCKED` 상태이며, 어떤 프로젝트도 `DESCRIPTIVE`/`COMPARABLE`/`RANK_ELIGIBLE` 로 승격되거나 자가 승인되지 않았다(`HOLD`).
