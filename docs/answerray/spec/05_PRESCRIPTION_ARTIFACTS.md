# 05 · 처방 실행물과 배포 확인

처방은 지금 문장 목록(`prescriptionSteps`)이다. 2단계와 4단계 처방에 고객이 붙여 넣을 수 있는 실행물을 더한다. v0 은 틀로 조립하며 LLM 을 쓰지 않는다.

## 1. 대상

| 처방 | 실행물 | `maps_interventions.action_type` |
|---|---|---|
| `P2_open_robots_sitemap` | robots.txt 수정안 | `robots_sitemap_update` |
| `P4_html_table_jsonld` | 정본 값의 HTML 정의 목록(또는 표) + JSON-LD | `html_table_refactor`, `jsonld_embed` |

P1 · P3 · P5 · P6 는 문장 처방 그대로 둔다. llms.txt 는 만들지 않는다 (개념서 §11.5 는 효과의 근거로 내세우지 않는다고 적는다).

## 2. 값의 출처 (ARAY-INV-06)

- 실행물에 들어가는 숫자와 날짜는 **수집 시각에 유효하고 확인 수준이 `doc_verified` 이상인 정본 버전**의 `value_raw` · `valid_from` · `confirmed_at` 에 있는 것뿐이다.
- 확인 수준이 `unreviewed` 인 정본은 값을 쓰지 않고 `[확인 필요: 항목명]` 을 넣는다.
- 검사: 실행물의 두 자리 이상 숫자 토큰이 모두 허용된 정본 값의 숫자 토큰 안에 있어야 한다. `artifact_numbers_outside_ledger` 가 빈 목록이어야 통과다.
- 사례: `fixtures/artifacts/p4_ok.html` (통과), `negative/p4_number_not_in_ledger.html`, `negative/p4_unreviewed_value_used.html` (둘 다 걸려야 한다).
- 한계: 한 자리 숫자는 검사하지 않는다. `[가설]`

## 3. 실행물 규칙

**P2 robots.txt 수정안**

- 현재 robots.txt 의 규칙을 유지하고, 검색 색인 분류의 수집기만 허용으로 바꾼 안을 낸다.
- 학습용 분류는 현재 설정을 그대로 둔다. 바꿀지는 고객이 정한다. 권고하지 않는다.
- `Sitemap:` 이 없으면 한 줄을 더한다. 주소는 고객이 입력한 값만 쓴다.
- 맨 위 주석에 `artifact.p2_note` 를 넣는다: 개방이 AI 답변을 바꾼다는 근거는 아직 없다 (C-8 · C-14 미검증).
- `s2_declared_block_but_captured` 주석이 붙은 간극에서는 이 실행물을 보조 항목으로만 보여 준다.

**P4 정의 목록 + JSON-LD**

- 항목 이름은 `MapsPropDefinition.labelKo`, 값은 `value_raw` 그대로. 다듬거나 요약하지 않는다.
- 값 옆에 적용 시작일(`valid_from`)과 확인일(`confirmed_at`)을 적는다.
- JSON-LD 는 `FAQPage` 의 질문·답 한 쌍씩으로 낸다. 질문 문장은 엔티티 이름 + 항목 이름 틀로 만든다. 그 밖의 타입 매핑은 하지 않는다. `[가설]`
- 화면 글과 JSON-LD 에 같은 값이 들어간다. 다르면 생성 단계에서 실패시킨다.
- 뿌리 요소에 `data-maps-artifact` 와 `data-fact-versions` 를 넣어 어떤 정본 버전으로 만들었는지 남긴다.

**제외**

- `riskWeight` 가 4 이상인 속성은 실행물에서 뺀다 `[가설 값]`. 효능·의료·금융·법률 판단에 해당하는 값을 틀로 찍어 내지 않는다 (개념서 MAPS-INV-10). 운영자가 승인한 속성만 예외로 연다.
- 실행물 문장은 `lintMapsCopy` 를 통과해야 한다.

## 4. 개입 기록과 배포 확인

1. 고객이 실행물을 받으면 `maps_interventions` 에 한 행을 넣는다. `artifact_hash` = 실행물 글의 SHA-256, `target_url` = 붙일 페이지.
2. 고객이 배포했다고 표시하면 간극 작업을 `deployed_waiting_remeasure` 로 바꾸고 `page_signal_collect` 작업을 넣는다.
3. 재수집에서 해당 정본의 `in_raw_text` 가 `yes` 면 `verified_crawl_at` 을 그 수집 시각으로 채운다. P2 는 `robots_search_index` 가 `open` 이 되면 채운다.
4. 채워지지 않으면 간극 작업에 `artifact.verified` 대신 현재 신호를 그대로 보여 준다. 자동으로 닫지 않는다.
5. 전후 비교는 같은 `method_version` 의 신호끼리만 한다.

이 "배포한 것이 페이지에 실제로 들어갔는가"가 AnswerRay 의 배포 차단 가드를 대신한다. 저장소 접근이나 CI 연동 없이 확인할 수 있다.

## 5. 말할 수 있는 것

| 말할 수 있다 | 말하지 않는다 |
|---|---|
| "배포한 내용이 페이지의 글자로 확인되었습니다" | "AI 가 이제 맞게 답합니다" |
| "정본 값 3개 중 2개가 페이지의 글자로 들어 있습니다" | "가독성 67점" |
| "재측정에서 대조군 대비 차이는 …" (Proof, 대조군 있을 때) | "실행물 덕분에 좋아졌습니다" |
