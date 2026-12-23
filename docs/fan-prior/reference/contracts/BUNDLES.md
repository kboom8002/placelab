# 묶음 계약 v0.1 — 세 시스템이 주고받는 열두 종

- 작성: 이상은(㈜디지털미디어네트워크) · 2026-12-20 · v0.1 · 상태: 제안
- 정본: 이 폴더(`personalab/docs/dmoment-persona-loop/contracts/`). kplacelab과 D-MOMENT의 문서 세트에는 같은 파일의 사본이 `reference/contracts/`에 있다. 사본을 고치지 않는다.
- 스키마: `persona_loop_bundles.v0.1.schema.json`(JSON Schema draft-07로 적었다. personalab `schemas/`로 올릴 때 2020-12 선언으로 바꾼다)
- 검증: `python3 validate_bundles.py <파일>` · 자체 시험 `python3 validate_bundles.py --self-test`

## 1. 묶음 열두 종

| `bundle_kind` | 보내는 쪽 → 받는 쪽 | 담는 것 | 빼는 것 | 개인 단위 |
|---|---|---|---|---|
| `question_ai_perception` | kplacelab → personalab | 질문 목록과 빈도, 대상별 AI 인식 프로필, AI가 추정한 팬 값(`data_origin=simulated`) | AI 응답 원문 | 아님 |
| `source_map` | kplacelab → personalab | AI가 팬 질문에 답하며 인용한 출처의 목록, 인용 횟수, robots 판정, 공식 API 유무 | 페이지 원문 | 아님 |
| `first_party` | 디스패치 → personalab | 스타 × 나라 × 기간별 관심 집계, 인스타그램 자사 게시물 댓글의 짧은 구간 | 독자·작성자를 알아볼 수 있는 정보 | 댓글 작성자는 가명 키 |
| `scene_stimulus` | D-MOMENT → personalab | 공개 전 장면의 id, 컷 목록과 순서, 설명문, AI 자동 결 태그, 공개 예정 시각. 그림자 실행의 자극 | 이용자 정보 | 아님 |
| `behavior_rows` | D-MOMENT → personalab | 가명 키별 행동 행, 한 탭 응답, 앱 안 설문 응답 | 실명, 연락처, 계정 id, 펜팔 편지 | 예 |
| `note_text` | D-MOMENT → personalab | 분석 사용을 켠 이용자가 켠 뒤에 쓴 노트 글 | 켜기 전 글, 켜지 않은 이용자의 글, 카드 글 | 예 |
| `ratings` | VBTI 평정 코어 → personalab | 가명 키별 평정, 방법 버전 | 실명, 계정 id | 예 |
| `persona_release` | personalab → D-MOMENT, D-Lab | 페르소나 버전, 상태, 구성비와 구간, 성적표 참조, 한계 문구 | D-Lab·외부용에는 개인 단위 값 | D-MOMENT용만 소속 확률 |
| `experiment_result` | personalab → D-Lab, D-MOMENT | 합성 반응 분포, 실행 영수증, `SIMULATED` 표시, 그림자 실행 여부 | — | 아님 |
| `outcome` | D-Lab, D-MOMENT → personalab | 실제 반응과 성과, 측정 기간, 대조군 값 | 계약 금액 세부 | 아님 |
| `draft_set` | personalab → D-MOMENT | 장면 하나의 언어권별 초안(제목·설명문·질문), 초안을 만든 방식(`arm`), 합성 패널이 짚은 표시, 원어민 확인 상태. `AI_DRAFT` 표시 | 이용자 글의 인용, 이용자 정보 | 아님 |
| `ux_findings` | 검사 실행자(`auditor`) → personalab | 페르소나 과제별 완료 여부와 단계 수, 화면별 사용성 관찰(본 것), 감성 예측(분포). `SIMULATED` 표시 | 로그인 정보, 다른 이용자의 화면 내용 | 아님 |

D-MOMENT는 팬 질문(문장·종류·건수)을 `question_ai_perception` 묶음에 `questions`만 채워 kplacelab에 보낸다. kplacelab이 이를 질문 은행에 합친 뒤 완성된 묶음을 personalab에 보낸다.

이용자가 동의를 거두거나 계정을 지우면 D-MOMENT는 `behavior_rows` 묶음에 `event=withdraw` 행을 실어 보낸다. 받는 쪽은 그 가명 키의 개인 단위 행을 지운다.

2026-12-20에 응용 묶음 두 종(`draft_set`, `ux_findings`)을 더했다. 편집자가 어느 초안을 골랐고 얼마나 고쳤는지는 `outcome` 묶음에 `metric=draft_selected`, `draft_edit_ratio`로 싣고, 언어별 실제 반응은 `segment.lang`으로 나눈다. 화면별 실제 이탈은 `outcome` 묶음에 `object_ref=<화면 경로 패턴>`, `metric=step_dropoff_rate`·`task_completion_rate`, `segment.lang`으로 싣는다. 최소 인원(`min_cell_n`) 아래 칸은 싣지 않는다. 집단별 이탈은 personalab이 `behavior_rows`의 화면 이동 행(`event=screen_view`, `item_id=<화면 경로 패턴>`)과 소속 확률로 직접 계산한다. kplacelab의 AI 인식 프로필에는 언어별 표기 목록(`surface_forms`)을 실을 수 있다.

화면에 대한 사람 평정은 `ratings` 묶음을 그대로 쓴다. `stimulus_id`는 `screen:<화면 경로 패턴>@<언어>@<화면 크기>` 모양으로 적는다. 과제를 끝낸 직후의 한 탭 응답은 `behavior_rows`의 `event=onetap` 행으로 온다. 화면 로딩 시간은 `event=screen_view` 행의 `value`(밀리초)와 `country`로 오고, 나라별 요약은 `outcome`에 `metric=screen_load_ms_p75`, `segment.country`로 싣는다.

공개 팬 담론의 수집과 코딩은 묶음으로 주고받지 않는다. personalab이 자기 수집 경로(`SourceContract`, `packages/crawler`, 담론 코더)로 직접 한다. kplacelab은 어디를 모을지 알려 주는 `source_map`만 보낸다.

## 2. 머리 필드(모든 묶음 공통)

| 필드 | 뜻 |
|---|---|
| `bundle_id`, `project_id`, `object_version`, `schema_version` | 식별과 버전. 같은 `bundle_id`를 두 번 받으면 버린다. 옛 `object_version`이 새 것을 덮지 못한다 |
| `produced_by` | 만든 시스템 |
| `occurred_from`, `occurred_to` | 자료가 일어난 기간 |
| `available_at` | **그때 이용할 수 있었던 시각.** 예측과 검증에는 기준 시점 이전에 이용할 수 있었던 자료만 쓴다 |
| `payload_sha256` | `payload`를 키 정렬·공백 없는 JSON으로 적은 뒤 계산한 해시 |
| `data_origin` | `measured` 측정함 · `computed` 계산함 · `simulated` 합성함 · `authored_seed` 작성함 · `unmeasured` 측정 안 함 |
| `measurement_condition` | AI가 관여한 자료의 모델, 계열, 언어, 프롬프트 버전, 검색 사용 여부, 관측 시각 |
| `population_version` | 모집단 버전. 'D-MOMENT 이용자'와 '모집 패널'을 섞지 않는다 |
| `pseudonym_key_version` | 가명 키 버전. 개인 단위 묶음에 필수 |
| `contains_personal_data`, `consent_scope`, `age_filter`, `min_cell_n` | 개인정보 포함 여부, 동의 범위(서비스·연구·노트·패널), 연령 필터, 집계의 최소 인원 |

## 3. 스키마 밖 규칙(검증기가 본다)

- R1 `payload_sha256`이 내용과 맞아야 한다.
- R2 묶음 어디에도 `email`, `phone`, `name`, `nickname`, `handle`, `account_id`, `user_id`, `ip`, `device_id` 같은 키가 없어야 한다.
- R3 `available_at`은 `occurred_to`보다 앞설 수 없다.
- R4 노트 글은 분석 사용을 켠 시각(`opt_in_at`) 뒤에 쓴 것만 싣는다.
- R5 `audience`가 `dmoment`가 아닌 발행 묶음에는 `memberships`를 싣지 않는다.
- R6 개인 단위 묶음은 `contains_personal_data=true`와 `pseudonym_key_version`을 가진다.
- R7 `draft_set`은 `data_origin=simulated`이고, 사실이 어긋났다는 표시(`fact_drift`)가 있는 초안은 원어민 확인 통과(`passed`)가 될 수 없다.
- R8 `ux_findings`는 `data_origin=simulated`이고, 감성값에는 축·분포·3회 이상 반복과 출처(`affect_source`: `llm_only` LLM 단독, `model_calibrated` 사람 평정으로 보정한 모형, `human_rated` 사람 평정)가, 사용성 관찰에는 본 내용과 분류가 있어야 한다. 모형으로 보정한 값에는 모형 버전을 붙인다.

## 4. 가명 키

- 모양: `pk_` + 소문자·숫자 16~64자. D-MOMENT가 계정 id와 비밀 키로 HMAC을 계산해 만든다. 단순 해시를 쓰지 않는다.
- 계정과 가명 키를 잇는 표는 D-MOMENT 안에만 두고 다른 표와 떨어뜨려 보관한다. personalab, kplacelab, VBTI에 주지 않는다.
- 비밀 키를 바꾸면 `pseudonym_key_version`을 올린다. 버전이 다른 키끼리는 자동으로 잇지 않는다.
- 받는 쪽은 가명 자료에서 사람을 다시 알아내려는 처리를 하지 않는다.

## 5. 파일과 보관

- 이름: `<bundle_kind>/<YYYYMMDD>/<bundle_id>.json`, 옆에 `<bundle_id>.sha256`.
- 개인 단위 묶음(`behavior_rows`, `note_text`, `ratings`, D-MOMENT용 `persona_release`)은 git에 올리지 않는다. 비공개 저장소(운영)나 저장소 밖 폴더(개발)에 두고, 위치는 환경 변수 `PERSONA_LOOP_EXCHANGE_DIR`로 받는다.
- 받는 쪽은 받은 묶음마다 원장 한 줄(`bundle_id`, 해시, 받은 시각, 검증 결과)을 남긴다.

## 6. 이벤트로 넘어갈 때

묶음 교환이 안정되면 personalab 고도화 명세 19.2절의 이벤트 여섯 종에 `audience.persona.published.v1`, `audience.scorecard.issued.v1`을 더한다. 전달은 중복을 전제로 하고 받는 쪽에서 거른다.
