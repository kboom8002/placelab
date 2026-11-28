# AWP02 작업 지시 · 렌즈 1 수집기 (ADR-0035)

`kplacelab` 저장소에서 `AGENTS.md`, `docs/answerray/AGENTS_addendum.md`, `adr/0035`, `spec/02` · `03` · `07`, `spec/tools/reference_lens1.py`, `spec/fixtures/cases` · `robots`, `workpacks/AWP02.md` 를 읽고 **계획을 제시한 뒤 승인을 기다린다.**

구속: `AGENTS.md` INV-5 · 17, ARAY-INV-02 ~ 04, `lib/constants/scanner.ts` 의 상수.

범위: 순수 모듈(`robots.ts` · `html-extract.ts` · `fact-match.ts` · `lens1.ts`), 주소 검사, 요청기(`fetch` 주입), 운영자용 작업 실행 경로.

순서: 사례 11건과 robots 10건을 읽는 테스트 먼저 → 순수 모듈 → 주소 검사와 요청기(주입한 `fetch` 로 요청 수를 세는 테스트) → 작업 실행 경로.

기준: 순수 모듈의 출력이 `expected.json` 의 `page_signal` · `fact_results` 와 키·값이 모두 같아야 한다. 참조 구현은 규칙의 기준이지 옮겨 적을 코드가 아니다. 기대값이 틀렸다고 판단되면 고치지 말고 근거와 함께 보고한다.

게이트: G-A2. 요청 0건 검사 다섯 가지(정부 도메인, 미등록 호스트, 내부 주소, 우리 수집기 거부, robots 판정 불가)의 테스트 출력을 증거로.

금지: 헤드리스 브라우저와 그 의존, 다른 수집기 이름, 프록시, 재시도로 차단 넘기, 링크 따라가기, 본문 저장, `cited-page-fetcher.ts` 와 `inv-5-no-bypass.test.ts` 수정, 실제 외부 사이트로의 요청.

보고: spec/07 의 보고 양식. HTML 해석 의존을 더했으면 패키지 이름과 이유.
