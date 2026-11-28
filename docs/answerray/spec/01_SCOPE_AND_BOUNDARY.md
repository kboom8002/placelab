# 01 · 범위와 경계

## 1. AnswerRay v1.0 요소별 처분

| AnswerRay 요소 | 처분 | 이 저장소에서의 모습 | 근거 |
|---|---|---|---|
| 렌즈 1 (자바스크립트 없이 받는 원본, robots, head) | 가져온다 | `lib/maps/signals` 렌즈 1 | ADR-0034 |
| 수집기 3분류 권한 판정 | 바꿔서 가져온다 | 분류별 5값 판정(`open` 등) + 판정 불가 사유. 감점 없음 | INV-2 의 원칙 |
| `csr_gap` (원본 대 렌더 비율) | 바꿔서 가져온다 | 렌더 없이 `spa_shell_suspected` 3값 | INV-5 |
| `dark_img_ratio` (OCR 대조) | 바꿔서 가져온다 | OCR 없이 `image_dominant_suspected` 3값 + 정본 값이 글자로 있는가 | INV-5, ADR-0035 |
| `schema_shadow_diff` | 바꿔서 가져온다 | `jsonld_only_numbers` (화면 글에 없는 구조화 데이터 숫자) | — |
| 5축 100점 채점, 판정 배지 | 들이지 않는다 | 없음 | INV-3, INV-14, ARAY-INV-01 |
| 엔트로피·압축률·에너지 축 (축 1~3) | 들이지 않는다 | 없음. 검증된 관련이 없고 산식 공개 범위가 정해지지 않았다 | INV-12, 개념서 MAPS-INV-19 |
| 77:23 라우팅 | 들이지 않는다 | 원인 6단계가 그 역할을 한다 | — |
| IESCL 숫자 무창작 게이트 | 바꿔서 가져온다 | 실행물의 값은 확인된 정본에만 (ARAY-INV-06) | spec/05 |
| 카트리지 1 (본문 패치, LLM 생성) | 바꿔서 가져온다 | P4 실행물. v0 은 틀로 조립하고 LLM 을 쓰지 않는다 | spec/05 |
| 카트리지 2 (robots · JSON-LD · llms.txt) | 일부 가져온다 | P2 · P4 실행물. llms.txt 는 만들지 않는다 | 개념서 §11.5 |
| 카트리지 3 (CMS 이관 CSV) | 보류 | — | 별도 ADR |
| B-3 배포 차단 가드 | 보류 | 대신 "재수집으로 배포 확인" | spec/05 §4 |
| 공개 퍼머링크, OG 카드, 화이트라벨 | 들이지 않는다 | 결과는 `/workspace` 와 `/studio` 세션 안에서만 | 비목표, INV-17 |
| 중증 판정 시 BSW-OS 리드 승격 | 들이지 않는다 | 없음 | 개념서 MAPS-INV-17, ARAY-INV-08 |
| User-Agent 선택 옵션 | 들이지 않는다 | `SCANNER_UA` 하나 | INV-5 |
| 요금제·미터링 | 들이지 않는다 | `maps_billing_*` 가 이미 있다. 가격은 `price_status` 규칙을 따른다 | ADR-0027 |
| "5초 진단" · "인용률 상승" 표현 | 들이지 않는다 | `ui_copy` 의 한계 문구 | 금지어, 개념서 §11.7 |

## 2. 서비스 경계

- 신호를 모으는 대상은 승인된 MAPS 테넌트의 등록 도메인이다. 공익 트랙의 단위(`units`)는 대상이 아니다.
- 신호는 MAPS 의 원인 진단과 실행물에만 쓴다. 공익 지표(공식 근거율·피해 위험 건수)에 섞지 않는다.
- 무료 점검(`/studio`)은 적격성 검사를 통과한 요청자의 도메인 한 곳에 대해 렌즈 1 을 한 번 돌린다. 결과에 고유 주소를 주지 않는다 (AWP05).

## 3. 데이터 방화벽

| 방향 | 규칙 |
|---|---|
| `lib/maps/signals` → `lib/maps/core` | 타입과 순수 함수만 가져온다 |
| `lib/maps/signals` → `lib/maps/billing` | 가져오지 않는다 (ARAY-INV-08) |
| `lib/maps/signals` → `lib/jeongdap` | `enforceHostRateLimit` 과 상수만. 판정기(`source-stages`)는 복사하지 않고 규칙만 따른다 |
| `lib/maps/signals` → `lib/kbrandlab` | 가져오지 않는다 (ADR-0025) |
| `maps_page_signals` ↔ `units` · `probe_*` · `observe_*` · `kbl_local_*` | 외래키·조인 없음 |
| `lib/maps/core` → `lib/maps/signals` | 가져오지 않는다. 코어는 3값 입력만 안다 |

## 4. 하지 않는 것

- 테넌트가 등록하지 않은 도메인의 수집, 경쟁사 페이지 수집
- 수집 차단의 우회, 이름 위장, 프록시 회전, 헤드리스 렌더
- 신호의 합산·서열화, 테넌트 사이의 신호 비교표
- 신호를 근거로 한 "AI 답변이 좋아진다"는 문장
- 정본 대장에 없는 값의 생성
