# 01 범위와 경계

상태: 제안 · v0.1 · 2026-12-20. 요구사항 ID는 `FR-FP-*`, 시험은 `TC-FP-*`다. FR-FP-10·11(언어별 표기 목록, 응용 가설 등록)은 `spec/06_APPLICATIONS.md`에 있다.

## 들어오는 것과 나가는 것

| 방향 | 무엇 | 형식 | 어디서·어디로 |
|---|---|---|---|
| 들어옴 | 팬 질문(문장, 종류, 건수) | `question_ai_perception` 묶음에서 `questions`만 채운 것 | D-MOMENT → kplacelab |
| 들어옴 | 팬 집단 설명과 판단 차원 목록(AI 추정에 쓸 문항) | `reference/` 의 차원 표와 personalab이 주는 집단 설명 파일 | personalab → kplacelab |
| 나감 | 질문 은행, AI 인식 프로필, AI가 추정한 팬 값 | `question_ai_perception` 묶음 | kplacelab → personalab |
| 나감 | 출처 지도 | `source_map` 묶음 | kplacelab → personalab |
| 나감 | 가설 사전 등록의 해시 | 사전 등록 API 응답 | kplacelab → personalab |

## 요구사항

| ID | 요구사항 | 받아들이는 기준 |
|---|---|---|
| FR-FP-01 | D-MOMENT가 보낸 팬 질문을 검증해 질문 은행에 합친다 | 가명 키·개인 자료가 든 입력은 거부. 같은 질문은 하나로 합치고 건수를 더한다 |
| FR-FP-02 | 질문 은행을 언어·대상·종류·빈도와 함께 내보낸다 | 질문마다 출처(`kplacelab_probe`·`dmoment_starpage`·`dmoment_zero_result`·`editor`)가 있다 |
| FR-FP-03 | 대상 × 언어 × 모델별 AI 인식 프로필을 내보낸다 | 실측이고 안정성 규칙을 거친 결과만. 판정 6분류의 건수와 분모, 측정 조건이 있다 |
| FR-FP-04 | AI가 추정한 팬 값을 별도 실행 종류로 만든다 | 실측 조회·집계에 섞이면 차단된다. 값마다 `simulated` |
| FR-FP-05 | AI 추정의 폭에 반복·문구 변형·모델 계열 사이의 흔들림을 넣는다 | 세 흔들림이 따로 기록되고 합친 폭이 나간다 |
| FR-FP-06 | 출처 지도를 만든다 | 도메인마다 인용 횟수, 질문, 언어, robots 판정, 공식 API 유무, 계약 상태 |
| FR-FP-07 | HP1~HP10을 사전 등록한다 | 등록 시각이 수집 시작보다 앞선다. 해시가 나온다 |
| FR-FP-08 | 묶음을 쓰고 해시를 붙이고 내보내기 원장에 남긴다 | `validate_bundles.py` 통과. 원장에 받는 쪽 식별자가 없다 |
| FR-FP-09 | 페이지 수정 뒤 다시 측정한 프로필을 새 `object_version`으로 보낸다 | 옛 버전을 덮지 않는다. 측정 시각이 붙는다 |

## 넣지 않는 것

- 순위, 점유율, 총점, 등급, AI가 말한 순서
- AI 응답 원문과 그 발췌
- 공공기관 단위와 정답노트 공개 지표
- 팬 개인 자료, 가명 키
- 공개 팬 담론의 수집(→ personalab)
