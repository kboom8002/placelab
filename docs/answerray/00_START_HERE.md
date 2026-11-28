# kplacelab · answerray 시작 문서

`docs/answerray/` 는 MAPS 스튜디오(ADR-0026 · 0027)의 **원인 6단계 진단을 관측 기반으로 바꾸는** 작업 문서 세트다. 작성 2026-11-28, 구현 0. 기존 문서·코드를 덮어쓰지 않는다.

## 왜 하는가

`diagnoseCause6Stage` 가 받는 원인 신호 5개는 지금 `lib/maps/core/index.ts` 의 시드에 손으로 적은 값이다. 개념서 §11.3 은 "있는데 기계에 읽히지 않음"을 가장 많이 관측된 지점으로 적고 있는데, 그것을 실제로 확인하는 수집기가 저장소에 없다. AnswerRay 기획의 렌즈 1 이 그 자리에 맞는다.

## 바뀌지 않는 것

- 합산 값·서열 0 (INV-3, INV-14, ADR-0017), 금지어(`FORBIDDEN_WORDS`), 비보증 고지
- 수집 규칙: `SCANNER_UA` 하나, robots 준수, 헤드리스 브라우저 미사용 (INV-5)
- A원칙: 지자체·정부 도메인은 상용 트랙 대상이 아니다 (INV-17, `checkMapsEligibility`)
- 결제는 측정·진단의 입력이 아니다 (ADR-0027)
- 공익 트랙(`units` · `probe_*` · `observe_*`)과 로컬레이다(`kbl_local_*`)는 건드리지 않는다 (ADR-0025)
- 효과는 대조군이 있을 때만 말한다 (`estimateMapsEffect`)

## 새로 들어오는 것

| 항목 | 문서 |
|---|---|
| 페이지 신호 계약 (robots 3분류 · 본문 지표 · 구조화 데이터 · 정본 값 대조) | [spec/02](spec/02_PAGE_SIGNAL_CONTRACT.md), `spec/schema/` |
| 렌즈 1 수집기 (적격성 → 주소 검사 → robots → 본문 → 대조 → 저장) | [spec/03](spec/03_COLLECTOR_LENS1.md), [ADR-0035](adr/0035-page-signal-collection-scope.md) |
| 원인 신호 3값과 관측 우선 규칙 | [spec/04](spec/04_DIAGNOSIS_INTEGRATION.md), [ADR-0036](adr/0036-cause-signal-tristate-observed-first.md) |
| P2 · P4 처방 실행물 (확인된 정본 값만)과 배포 확인 | [spec/05](spec/05_PRESCRIPTION_ARTIFACTS.md) |
| 신호 가설 등록(C-14)과 Proof 연결 | [spec/06](spec/06_EVIDENCE_AND_PROOF.md), `patches/EVIDENCE_C14_addition.md` |
| 신호 원장 스키마 | `db/2026xxxx_answerray_page_signals_draft.sql` |

## 들이지 않는 것 (AnswerRay v1.0 에서)

100점 총점과 판정 배지, 누구나 만드는 공개 스캔 주소, 중증 판정 시 영업 리드 자동 승격, 다른 회사 수집기 이름으로 수집, 렌즈 2(헤드리스 렌더)와 OCR, llms.txt 배점, 독립 모노레포(Next.js 16 · Rust 워커). 이유는 [ADR-0034](adr/0034-answerray-as-maps-page-signal-layer.md) 와 [spec/01](spec/01_SCOPE_AND_BOUNDARY.md).

## 먼저 알아야 할 현재 상태

[`WP00_BASELINE_AUDIT.md`](WP00_BASELINE_AUDIT.md) 에 발견 사항 13건이 있다. 그중 작업 순서를 바꾸는 것:

- MAPS 화면과 API 는 시드 데이터로만 동작한다. `maps_*` 테이블을 읽거나 쓰는 코드가 없다. 렌즈 1 이 MAPS 의 첫 실데이터 경로가 된다.
- `maps_*` 테이블 26개 가운데 12개는 RLS 가 꺼져 있다. 실데이터를 넣기 전에 AWP00 에서 실제 DB 상태를 확인한다.

## 읽기 순서

README → WP00 → adr/0034~0036 → spec/01~07 → WORK_ORDER → workpacks/AWP00~05 → prompts/

## 정본

`spec/schema/` (PageSignal · FactResult · CauseSignalTri · Diagnosis), `spec/fixtures/cases` (사례 11건과 기대값), `spec/fixtures/negative` (반례 15건), `spec/fixtures/robots`, `spec/fixtures/artifacts`, `spec/copy/ui_copy.ko.json`, `spec/policy/banned_terms.json`, `spec/tools/reference_lens1.py` (규칙의 참조 구현), `python3 spec/tools/validate_answerray.py`.

규칙 문장과 참조 구현이 다르면 **참조 구현과 픽스처가 우선**이고, 문장을 고친다.
