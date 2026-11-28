# kplacelab · gap-service 시작 문서

`docs/gap-service/`는 affect-tier(ADR-0028~0030) 위에 **격차·사전 등록·전후 측정·정정을 외부(aem-pdl)에 서비스로 제공하는 API 층**을 더한다. 작성 2026-11-07, 구현 0. 기존 문서·코드를 덮어쓰지 않는다.

## 바뀌지 않는 것
규칙 판정(`judged_by=rule`), 순위·등급·총점 0(ADR-0017), 봉인 공식·공개 어휘, 공공 방화벽(ADR-0025: `probe_*` 공공 ↔ `kb_*`/`kbl_local_*`), 편집 독립, 통지·정정·설명 게재권, 사람 좌표 0.

## 새로 들어오는 것
| 항목 | 문서 |
|---|---|
| 프로브 API(ProbeRequest → ProbeResult: affect_verdict 4값·밴드·분모) | [spec/02](spec/02_PROBE_API.md) |
| 공유 사전 등록 API(PAP 제출·hash·frozen·해소 기록) | [spec/03](spec/03_PREREG_API.md) |
| 전후 측정 API(발행 시점 등록 → 재프로브 → 시계열) | [spec/04](spec/04_PREPOST_AND_CORRECTION_API.md) |
| 정정·통지 API | [spec/04](spec/04_PREPOST_AND_CORRECTION_API.md) |
| 서비스 경계·방화벽 보강(테넌트 식별자 비저장) | [spec/01](spec/01_SERVICE_BOUNDARY.md), [ADR-0031](adr/0031-probe-as-service.md) |

## 읽기 순서
README → adr/0031~0033 → spec/01~05 → WORK_ORDER → workpacks/PWP04~06 → prompts/.
## 정본
`spec/schema/`(ProbeRequest·ProbeResult·PreregSubmission·ResolutionRecord·CorrectionRequest + affect_verdict·prereg_record_ext 참조), `spec/fixtures`, `spec/fixtures/negative`, `python3 spec/tools/validate_gap.py`.
