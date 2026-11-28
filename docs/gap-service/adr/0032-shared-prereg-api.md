# ADR-0032 · 공유 사전 등록 레지스트리를 API로 연다(ADR-0030 구현)

- 상태: 제안 (2026-11-07) · 관련: ADR-0025·0028·0029·0030, `AGENTS.md` INV-1~7, SaaS 기획 v1.0

## 결정
1. `POST /prereg`는 PAP 본문 또는 hash·`frozen_at`·질문 계약 참조를 받아 `prereg_record_ext`로 저장한다. 동결 뒤 수정 불가, 개정은 새 레코드(`supersedes`).
2. `POST /prereg/{id}/resolutions`는 해소 데이터(집계·식별자 0)를 받아 `ResolutionRecord`로 기록하고 웹훅을 보낸다.
3. 레지스트리는 공개 열람 가능(hash·질문·해소 규칙·해소 결과), 봉인 추정 원문은 해소 뒤에만.
## 결과
AEM·D-Lab·VBTI의 모든 가설이 한 레지스트리에 남는다. kplacelab의 정체성(사전 등록·정정)이 플랫폼 전체의 과학 장치가 된다.
