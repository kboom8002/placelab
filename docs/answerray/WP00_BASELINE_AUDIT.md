# WP00 · 기준선 실사 (AS-IS)

상태: 문서·코드 실사 완료 (2026-11-28, 저장소 파일 기준) · 실제 DB 실측 미실행 · 테스트 미실행
방법: 파일 읽기, 그리고 `20261023000001_maps_core_and_billing.sql` 을 임시 Postgres 16 에 올려 재현.

## 1. 이미 있는 것 (재사용)

| 자산 | 위치 | 이 작업에서의 쓰임 |
|---|---|---|
| 원인 6단계 진단과 처방 표 | `lib/maps/core/cause-diagnosis.ts`, `constants.ts` `MAPS_STAGE_PRESCRIPTION_META` | 입력을 3값으로 넓힌다 (AWP03) |
| 간극 엔진 | `lib/maps/core/gap-engine.ts` `computeGapForProperty` | `causeSignal` 을 신호에서 받는다 |
| 이원 시간 정본 대장 | `maps_fact_versions`, `lib/maps/core/as-of.ts` | 정본 값 대조, 실행물의 유일한 값 출처 |
| 대조군 효과 추정 | `lib/maps/core/effect.ts` `estimateMapsEffect` | 신호 가설의 검증 도구 (AWP05) |
| 적격성 게이트 | `lib/maps/core/eligibility.ts` | 수집 전 검사 |
| 문구 검사 | `lib/maps/core/copy-lint.ts`, `FORBIDDEN_WORDS` | 신호 문구·실행물 검사 |
| 수집기 규칙 | `lib/constants/scanner.ts` (`SCANNER_UA`, 1.5초 간격, 호스트당 일 60회, 리다이렉트 3회, 10초) | 그대로 사용 |
| 인용 페이지 수집기 | `lib/jeongdap/cited-page-fetcher.ts` | 간격 제한(`enforceHostRateLimit`) 재사용 |
| 숫자 대조 규칙 | `lib/jeongdap/source-stages.ts` `matchesNumberToken` | 정본 값 대조의 출발점 |
| JSON-LD 생성기 | `lib/kbrandlab/local/jsonld-generator.ts` | P4 실행물의 형태 참고 (코드는 공유하지 않는다 — 방화벽) |
| 개입 기록 | `maps_interventions.artifact_hash`, `verified_crawl_at` | 실행물 해시, 배포 확인 시각 |
| 작업 큐 | `maps_jobs` | `page_signal_collect` 종류 추가 |
| 불변식 테스트 실행기 | `tests/invariants/run-all.ts` (22개) | 신규 1개 등록 |

## 2. 발견 사항

| # | 발견 | 근거 | 영향 | 조치 |
|---|---|---|---|---|
| F-1 | MAPS 화면과 API 가 시드로만 동작한다. `maps_*` 테이블을 읽거나 쓰는 코드가 없다 | `app lib scripts` 에서 `from('maps_` 검색 0건. `/api/workspace/overview` 는 `buildMapsWorkspaceSnapshot` 만 호출 | 렌즈 1 이 MAPS 의 첫 실데이터 경로가 된다. 저장 계층이 없다 | AWP01 에 저장 계층 포함 |
| F-2 | 무료 점검 API 가 요청자의 기관명 아래 시드 테넌트(`ten-seoulmiso`)의 수치를 미리보기로 돌려준다 | `app/api/studio/free-check/route.ts` | 화면에 예시 표시가 없으면 남의 수치를 요청자의 것으로 읽게 된다 (개념서 MAPS-INV-14) | AWP00 에서 화면 표시 확인, AWP05 에서 실제 렌즈 1 결과로 교체 |
| F-3 | 워크스페이스 API 가 `tenantId` 를 쿼리에서 받고 구성원 검사를 하지 않는다 | `app/api/workspace/overview/route.ts` | 지금은 시드라 노출이 없다. 실데이터를 붙이는 순간 다른 테넌트 조회가 된다 | AWP01 에서 신호 조회 경로에 구성원 검사 |
| F-4 | `maps_*` 테이블 26개 중 12개는 RLS 가 꺼져 있다: `maps_alerts`, `maps_audit_log`, `maps_billing_invoices`, `maps_billing_payments`, `maps_billing_subscriptions`, `maps_canary_results`, `maps_cohorts`, `maps_eligibility_checks`, `maps_engines`, `maps_jobs`, `maps_prop_dictionary`, `maps_question_sets` | 임시 DB 에서 `pg_class.relrowsecurity` 조회. Supabase 기본 권한을 흉내 낸 조건에서 익명 역할로 `maps_jobs`, `maps_billing_payments`, `maps_canary_results` 조회됨 | 결제 기록, 비공개 카나리 결과, 작업 큐가 공개 키로 읽힐 수 있다 | AWP00 에서 실제 DB 확인 뒤 별도 마이그레이션 |
| F-5 | RLS 는 켜졌으나 정책이 없는 테이블 10개: `maps_billing_orders`, `maps_entities`, `maps_fact_versions`, `maps_gap_tasks`, `maps_interventions`, `maps_judgments`, `maps_objections`, `maps_observations`, `maps_reports`, `maps_runs` | 같은 조회 | 서버 역할로만 읽는다면 의도대로다. 사용자 세션으로 읽을 계획이면 정책이 필요하다 | AWP00 에서 방침 결정 |
| F-6 | 원인 6단계의 순서와 정의가 코드와 개념서에서 다르다. 코드: 정본 유무 → 수집 접근 → 검색 발견 → 기계 가독 → 구버전 경합 → 모델 내부. 개념서 §11.3: 정보 없음 → 기계 미가독 → 오래됨 → 수집 차단 → 다른 출처 우세 → 채널 불일치 | `cause-diagnosis.ts`, `maps-concept-repo-v1.0.md` §11.3 | 어느 쪽이 정본인지에 따라 처방 순서가 달라진다 | 이 세트는 코드(테스트가 묶여 있음)를 따른다. 결정은 열린 항목 O-1 |
| F-7 | MAPS 불변식 번호가 코드 주석과 개념서 §13.2 에서 서로 다른 내용을 가리킨다. 예: `MAPS-INV-06` 은 `constants.ts` 에서 비보증 고지, 개념서에서 측정·개선 담당 분리. `MAPS-INV-07` 은 `effect.ts` 에서 대조군 규칙, 개념서에서는 08 | 두 파일 대조 | 번호로 지시하면 다른 규칙이 적용될 수 있다 | 이 세트는 개념서 번호로 쓰고 내용을 함께 적는다. 정리는 O-2 |
| F-8 | `isAllowedByRobotsTxt` 는 `Disallow: /` 만 본다. 경로별 규칙, 와일드카드, 가장 긴 일치를 적용하지 않는다 | `cited-page-fetcher.ts` | 경로만 막은 사이트를 열림으로 판정한다 | 렌즈 1 은 새 해석기를 쓴다. 기존 함수는 공익 트랙이 쓰므로 건드리지 않는다 |
| F-9 | 인용 페이지 수집기는 robots.txt 요청이 실패하면 본문 요청을 진행한다 | 같은 파일의 `catch` 절 | INV-5 를 넓게 읽으면 판정 불가 때는 요청하지 않는 쪽이 안전하다 | 렌즈 1 은 요청하지 않는다. 기존 동작 변경은 O-3 |
| F-10 | `inv-5-no-bypass.test.ts` 가 `playwright` · `puppeteer` · `selenium-webdriver` 의존을 금지한다 | 테스트 본문 | 렌즈 2(렌더)는 이 저장소에 들어올 수 없다 | 의도대로. ADR-0035 에서 보류로 기록 |
| F-11 | "기술 접근성이 AI 응답 품질과 관련이 있다"는 주장(C-8)은 미검증이고, 영업 문장에서 둘을 인과로 잇는 것이 금지돼 있다. ADR-0011 은 robots 가 전면 차단인 수원시에서 검색을 켠 조건의 공식 도메인 인용률 90% 를 기록했다 | `EVIDENCE.md` C-8, `adr/0011` | AnswerRay 의 "검색봇 차단 감점"을 그대로 들이면 대장과 충돌한다 | ADR-0036 관측 우선 규칙, C-14 등록 |
| F-12 | PRD FR-100 의 G1~G6 풀이와 `types.ts` 의 G1~G6 이름이 다르다. PRD: 정확 간극 · 수요 가중 빈칸 · 사람의 오해 · 노후 출처 증폭 · 진짜 공백 · 지연 분리. 코드: presence · fact · time · source · context · engine | `PRD.md` 382행, `types.ts` | 이 작업의 범위 밖이나 간극 문구를 쓸 때 혼동된다 | 기록만. O-4 |
| F-13 | 저장소는 Next.js 14.2 다 | `package.json` | AnswerRay K-Pack 의 Next.js 16 조항(`revalidateTag` 두 번째 인자 등)은 해당 없다 | K-Pack 의 해당 조항을 가져오지 않는다 |

## 3. 실측 항목 (AWP00, 읽기 전용)

| 항목 | 기록 |
|---|---|
| 실제 DB 에 `20261023000001` 이 적용됐는가 | **미적용 확인** (2026-11-28 PostgREST 읽기 전용 조회 결과 `maps_tenants` 외 26개 `maps_*` 테이블 전체 `PGRST205` 미존재) |
| `select relname, relrowsecurity from pg_class where relname like 'maps\_%'` | 원격 DB 미적용으로 0행. 로컬 Postgres 16 재현에서 12개 미활성 확인 → `20261128000001_maps_rls_hardening.sql` 로 배포 전 전수 잠금 |
| `anon` · `authenticated` 역할의 `maps_*` 테이블 권한 (`information_schema.role_table_grants`) | 원격 DB `anon` 조회 전수 `404 PGRST205` (노출 0건). 신규 마이그레이션 적용 시 전 테이블 RLS 활성 + 서버 전용 기본 잠금 |
| `maps_*` 테이블별 행 수 (실데이터 유무) | 전 테이블 0행 (미생성 상태 · 실데이터 없음) |
| `/studio` 무료 점검 결과 화면에 `[가상]` 또는 `[예시]` 표시가 있는가 | **없음 확인** (`app/(public)/studio/page.tsx` 탭 2와 `app/api/studio/free-check/route.ts` 모두 `ten-seoulmiso` 시드 수치를 `[예시]`/`[가상]` 표기 없이 표시 → AWP05 에서 실제 렌즈 1 단건 결과로 전면 교체) |
| `pnpm test:invariants` 현재 통과 여부 (기준선) | **통과 (22/22 통과, 실패 0)** |
| `python3 docs/answerray/spec/tools/validate_answerray.py` 가 이 컴퓨터에서 도는가 (`jsonschema` 설치) | **통과 (`errors: 0`)** — Windows 환경 `python` 명령으로 정상 실행 (`jsonschema` 설치 확인) |

## 4. 열린 항목

| # | 결정할 것 | 기본안 | 결정 (2026-11-28 승인) |
|---|---|---|---|
| O-1 | 원인 6단계의 정본을 코드로 할지 개념서로 할지 | 코드 유지. 개념서에 대응표 추가 | **확정**: 현행 코드(`cause-diagnosis.ts`) 유지 |
| O-2 | MAPS 불변식 번호 정리 | 개념서 §13.2 를 정본으로, 코드 주석을 맞춘다 | **확정**: 개념서 번호 기준 + 규칙 본문 병기 |
| O-3 | 인용 페이지 수집기도 robots 판정 불가 시 요청하지 않게 바꿀지 | 공익 트랙 영향 평가 뒤 별도 PR | **확정**: 이번 범위 제외(`cited-page-fetcher.ts` 미수정) |
| O-4 | G1~G6 풀이 통일 | 범위 밖. PRD 와 코드 중 하나로 | **확정**: 이번 범위 밖 기록 유지 |
| O-5 | 테넌트 도메인의 소유 확인(DNS TXT · 메타 태그)을 둘지 | v0 은 운영자 승인(`eligibility_status`)으로 갈음. 무료 점검을 넓힐 때 도입 | **확정**: v0 은 `eligibility_status = 'approved'` 승인으로 갈음 |
| O-6 | HTML 해석에 `htmlparser2` 를 더할지, 의존 없이 쓸지 | `htmlparser2` 추가 (수집기 계열 패키지가 아니다) | **확정**: `htmlparser2` 도입 (AWP02) |
| O-7 | 수집 실행 위치: Next.js Route Handler(노드 런타임) 대 Supabase Edge Function | Route Handler + `maps_jobs`. ADR-0013 의 방향과 맞다 | **확정**: Node Route Handler(`/api/ops-maps/signals/run`) + `maps_jobs` |
| F-4/F-5 | 기존 `maps_*` 12개 테이블 RLS 누락 조치 | 별도 마이그레이션으로 RLS 활성화 | **확정**: `20261128000001_maps_rls_hardening.sql` 분리 작성 완료 |

## 5. 공백 → 요구

ARAY-R00(기준선) · R01~R04(계약·저장) · R05~R10(수집기) · R11~R14, R19(진단 결합) · R15~R17(실행물) · R18, R20(가설·입구). 전체는 `traceability/answerray_requirements.csv`.
