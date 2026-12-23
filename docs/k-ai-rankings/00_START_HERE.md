# kplacelab · K-AI 순위 세트 v0.1 — 시작하기

- 작성: 이상은(㈜디지털미디어네트워크) · 2026-12-21 · v0.1 · 상태: 제안(모든 작업 묶음 `planned`)
- 위치: `kplacelab/docs/k-ai-rankings/`. KPlaceLab 2.0 키트(`docs/KPlaceLab_2_0_Repo_Kit_KO/`), 기존 ADR, `private`·`.private`·`sealed/`는 고치지 않는다. ADR 세 편은 `docs/adr/0046~0048`로 옮겨 넣을 제안본이다.
- 짝 문서: 공동 계약 1.1의 KPlaceLab 작업서(KPL-3·4, 사본 `docs/aeo-sdd/atlas-studio-v1.1/`), BSW 고도화 세트(`bsw/docs/aeo-sdd/k-ai-rankings-v1/`), 통합 관제 세트(B5).
- 이 세트는 코드, 실측, 공표를 포함하지 않는다.

한 줄: KPlaceLab 2.0 키트가 만든 측정 엔진 위에, 매달 내는 K-AI 순위 3종(K-pop, K-화장품, K-POI)의 공개 규칙·차단 장치·상품·화면을 얹는다. 공공 측정의 무순위 원칙은 그대로 두고, K-AI 순위 범위에서만 순위 출력을 연다.

## 1. 이 세트가 더하는 것

| 번호 | 무엇 | 키트·기존 상태 | 규격 |
|---|---|---|---|
| 1 | K-AI 순위 범위의 순위 출력 정책 | 키트 P08: "별도 정책 승인 전 순위 출력은 잠근다". ADR-0006(지역 순위 없음)·0017(공개 지표 둘, 정답률·종합 점수 없음)은 공공 측정 규칙 | [ADR-0046](adr/0046-k-ai-ranking-output-scope.md) |
| 2 | 공개 순위는 AI 측정만, 유료 고객 격리 | 없음 | [ADR-0047](adr/0047-public-ranking-ai-only-and-paid-isolation.md), [spec/03](spec/03_EDITORIAL_SALES_SEPARATION.md) |
| 3 | 순위별 발표 주기, 관문, 사전 통지 | ADR-0016은 자체 측정에서 통지를 생략 | [ADR-0048](adr/0048-ranking-clocks-gates-prenotice.md), [spec/02](spec/02_PUBLICATION_RULES.md) |
| 4 | 순위 3종의 공개 차트와 비공개 진단 | 키트 A·B·C 설명서(각 2KB 안팎), 차트 12종 판정 사전 | [spec/01](spec/01_RANKINGS_DEFINITION.md) |
| 5 | 1월 시험 측정 실행표(336번)와 관문 0 판정표 | 설계만 있음 | [spec/04](spec/04_JAN_TEST_RUNBOOK.md) |
| 6 | 신인 증명(사다리 L0~L5, R1~R3) | Claude 문서에만 있음 | [spec/05](spec/05_NEWCOMER_PROOF.md) |
| 7 | 순위별 상품과 납품물 | 전략 기획안에만 있음 | [spec/06](spec/06_PRODUCTS_DELIVERABLES.md) |
| 8 | 공동 계약 1.1 기록 송수신 | 없음 | [spec/07](spec/07_RECORDS_IO.md) |
| 9 | 화면 8개 | 키트 03_OPERATIONS의 운영 화면 원칙 | [spec/08](spec/08_SCREENS.md) |

## 2. 읽는 순서

| 순서 | 문서 |
|---|---|
| 1 | 이 파일, [AGENTS_addendum](AGENTS_addendum.md) |
| 2 | 키트 `README.md`, `01_WORK_ORDER.md`(A01·B01·C01·P08·P09), `03_OPERATIONS.md`, `knowledge/SCIENCE.md`, `dav1/shared/` |
| 3 | 공동 계약 1.1 C06·C07·C08, KPlaceLab 작업서 사본 |
| 4 | adr/ 세 편 → spec/01~07 → spec/08·09 |
| 5 | [WORK_ORDER](WORK_ORDER.md), [작업 묶음](workpacks/WORK_PACKETS.md), [추적표](traceability/kr_requirements.csv), [Antigravity 프롬프트](prompts/ANTIGRAVITY_PROMPT.md) |

## 3. 관문 한눈에

| 관문 | 시점 | 무엇 |
|---|---|---|
| KR-G1 | 1월 시험 전 | 동결 세트로 336번을 돌릴 수 있다 |
| 사업 관문 0 | 1월 말 | 1위가 바뀌는 비율 30% 이하, 두 엔진 상위 5개 중 3개 이상 겹침 |
| KR-G2 | 첫 공개 전 | ADR-0046~0048 채택, 차단 장치 시험 통과, 법무 확인, BSW BKR-G2 |
| 사업 관문 1 | 3월 말 | 신인 R1·R2, 뷰티 진단→구독 10% 이상, 첫 세 번 발표 정정 1건 이하 |
| 사업 관문 2 | 6월 말 | 순위별 유료 고객 3곳 이상, 사계가 비교 상권보다 더 오름 |

## 4. 밝혀 둘 점

가설 단계의 제안이다. 사람 검토자와 법무 검토가 없었고 실측은 0건이다. kplacelab 코드는 경로와 키트 문서로 확인했고 실행하지 않았다. 디스패치·뷰티경제·LOCALOG와 월간 발표 일정을 합의한 적은 없다. 가격과 목표는 판단으로 정한 값이다. 저는 변호사가 아니므로 차트 발표, 화장품 표시, 명예훼손 위험은 법무 검토가 필요하다.
