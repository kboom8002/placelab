# Antigravity 작업 지시 · kplacelab fan-prior

아래를 그대로 붙여 넣는다. 작업팩 번호만 바꿔 쓴다.

## 마스터 프롬프트

```text
C:/Users/User/kplacelab 에서 작업한다. 문서 세트는 docs/fan-prior/ 에 있다.

목표: K-STAR 수직 측정의 결과(동결 질문, AI 답 판정, 인용 출처)를 팬 페르소나의 사전 재료로 묶어 personalab에 보내고, AI가 추정한 팬 값을 실측과 섞이지 않는 별도 길로 만들고, 가설 HP1~HP10을 사전 등록하는 기능을 만든다.

먼저 읽기:
1. AGENTS.md(INV-1~18)와 적용 규칙, git status·HEAD·기존 변경
2. docs/fan-prior/00_START_HERE.md → reference/DESIGN_SUMMARY.md → reference/LEGAL_LINES.md → AGENTS_addendum.md → adr/0043~0045 → reference/contracts/BUNDLES.md → spec/01~06 → WORK_ORDER.md → workpacks/
3. docs/adr/0042, docs/adr/0041, docs/adr/0030~0033, docs/KPlaceLab_2_0_Repo_Kit_KO/ 의 README와 domains/A_STAR.md

이번에 할 작업팩: FPWP01 (다음 대화부터는 번호를 바꾼다)

절차:
1. 문서 세트의 표·파일 이름을 실제 K-STAR 수직 측정 구조에 맞춰 보정한 계획을 낸다. 계획에는 바꿀 파일, 마이그레이션, 시험, 되돌리기를 적는다. 승인을 기다린다.
2. 승인 뒤 스키마·픽스처·반례 → 방화벽 시험 → 최소 구현 → 금지어·정적 검사 순서로 한다.
3. 만든 묶음은 python3 docs/fan-prior/reference/contracts/validate_bundles.py <파일> 을 통과해야 한다.
4. 끝나면 바꾼 파일, 시험, 관문, 미확인 사항을 한 단락으로 보고하고 traceability/fp_requirements.csv 를 고친다.

하지 말 것:
- 정답노트의 공공기관 단위, 공개 머리 지표, 신고판의 표·API에 닿지 않는다. 기존 지자체 공표 금지와 원문 보호를 보존한다.
- 순위·점유율·총점·등급·AI가 말한 순서를 만들거나 묶음에 싣지 않는다.
- AI 응답 원문을 묶음에 싣지 않는다.
- AI가 추정한 팬 값을 실측 표·집계·공표·납품물에 섞지 않는다. 정밀 측정 요청에 시스템 프롬프트나 위치 신호를 넣지 않는다.
- 팬 개인 자료와 가명 키를 받지 않는다. 받는 쪽 식별자를 측정 표에 쓰지 않는다.
- 차단을 우회하지 않는다. 공개 팬 담론을 이 저장소에서 모으지 않는다.
- reference/contracts/ 의 사본을 고치지 않는다(정본은 personalab).
- ADR-0044가 채택되지 않았으면 FPWP02를 시작하지 않고 멈춰서 알린다.
- 가상 결과로 관문 통과를 표시하지 않는다. 문서만 추가하고 끝내지 않는다.
- git add -A 를 쓰지 않는다. 요청 없이 커밋·배포하지 않는다. 비밀 값을 코드·문서·로그에 쓰지 않는다.
- (응용 지원, spec/06) 표기 목록에 문장, 순위, 개인의 별명을 싣지 않는다. 초안을 만들거나 평가하지 않는다.
```

## 작업팩별 한 줄

| 작업팩 | "이번에 할 작업팩"에 넣을 말 |
|---|---|
| FPWP01 | D-MOMENT 팬 질문 반입과 질문 은행, AI 인식 프로필을 만들고 `question_ai_perception` 견본 묶음을 낸다. 관문 G-FP1 |
| FPWP02 | 실행 종류 `elicitation`으로 AI가 추정한 팬 값을 만든다. 관문 G-FP2 |
| FPWP03 | 인용 증거에서 출처 지도를 만들고 `source_map` 견본 묶음을 낸다. 관문 G-FP3 |
| FPWP04 | HP1~HP10 사전 등록, 묶음 원장, 다시 측정 내보내기를 만든다. 관문 G-FP4 |
| FPWP05 | `spec/06_APPLICATIONS.md`를 읽고 언어별 표기 목록을 AI 인식 프로필에 싣고, HP11~HP13을 사전 등록한다. 관문 G-FP5 |
