# AGENTS 부록 · answerray

루트 `AGENTS.md` 와 MAPS 불변식(개념서 §13.2) 위에 추가한다. 아래를 어기는 코드는 반려한다.

| 번호 | 규칙 | 강제 수단 |
|---|---|---|
| ARAY-INV-01 | 신호에 합산 값·서열 값을 두지 않는다. 총점, 100점 환산, 판정 배지의 서열이 없다. 항목별 상태만 낸다 | 스키마 `additionalProperties:false`, 금지 키 검사, Semgrep `aray-no-composite` |
| ARAY-INV-02 | 페이지 본문을 저장하지 않는다. 해시와 개수만 남긴다. 정본 값은 복사하지 않고 `fact_version_id` 로만 가리킨다 | 테이블에 본문 열 없음, 스키마 반례 2종 |
| ARAY-INV-03 | 수집 대상은 `eligibility_status = 'approved'` 인 테넌트가 등록한 도메인뿐이다. 정부·지자체 도메인은 수집 전에 거절한다 | `checkMapsEligibility` 재사용, DB 제약 `chk_maps_page_signal_no_public_domain` |
| ARAY-INV-04 | 수집기는 `SCANNER_UA` 하나다. robots.txt 가 우리 수집기를 거부하거나 읽히지 않으면 본문을 요청하지 않는다. 헤드리스 브라우저를 쓰지 않는다 | `inv-5-no-bypass.test.ts` 그대로 통과, DB 제약 `chk_maps_page_signal_self_disallow`, Semgrep `aray-ua-literal` |
| ARAY-INV-05 | `unknown` 을 `yes` 나 `no` 로 합치지 않는다. 진단 결과에는 근거(`diagnosisBasis`)와 확인 못 한 단계(`unknownStages`)가 따라온다 | Diagnosis 스키마의 조건, 사례 `robots_5xx` |
| ARAY-INV-06 | 처방 실행물의 숫자와 날짜는 확인 수준이 `doc_verified` 이상인 정본에 있는 값뿐이다. 없으면 `[확인 필요: 항목명]` 으로 둔다 | `artifact_numbers_outside_ledger` 가 빈 목록 |
| ARAY-INV-07 | 페이지 신호와 AI 답변 사이의 관련이나 효과를 말하지 않는다. `EVIDENCE.md` C-14 의 상태 그대로 표기하고, 효과는 대조군이 있는 Proof 로만 말한다 | `lintMapsCopy`, `ui_copy` 금지어 검사 |
| ARAY-INV-08 | 신호와 진단을 영업 신호로 쓰지 않는다. 리드 표시 열, 자동 상담 승격이 없다. 결제 상태는 수집·진단의 입력이 아니다 | 금지 키 검사, Semgrep `aray-no-billing-import` |
| ARAY-INV-09 | 임계값, 수집기 목록, 판정 규칙을 바꾸면 `method_version` 을 올린다. 버전이 다른 신호는 기본적으로 비교하지 않는다 | `method_version` NOT NULL · 기본값 없음 |

## 문구

화면 문구는 `spec/copy/ui_copy.ko.json` 에서 가져온다. 코드에 문장을 직접 쓰지 않는다. 그 파일은 저장소 금지어, MAPS 추가 금지 표현, AI 서비스 실명(개념서 MAPS-INV-11)을 검사받는다.

robots.txt 수정안(P2 실행물) 안의 `User-agent:` 줄은 예외다. 수집기 이름을 써야 동작하는 파일이기 때문이다.

## 작업 범위

작업 묶음마다 `workpacks/AWP0N.md` 의 "건드리는 파일" 밖을 수정하지 않는다. 밖을 고쳐야 하면 멈추고 계획을 다시 낸다. `lib/maps/core/cause-diagnosis.ts` 와 `gap-engine.ts` 는 AWP03 에서만, `supabase/migrations/` 는 AWP00·AWP01 에서만 연다.
