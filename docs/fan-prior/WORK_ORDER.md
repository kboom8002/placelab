# 작업 지시서 · kplacelab fan-prior

- 발주: 이상은(㈜디지털미디어네트워크) · 2026-12-20 · v0.1 · 대상 `kplacelab` · 위치 `docs/fan-prior/`
- 수행: kplacelab 개발(AI 페어코더) · 작업팩 단위 PR
- 구속: `AGENTS.md` INV-1~18, ADR-0030~0033·0041·0042, 이 세트의 `AGENTS_addendum.md`와 제안 ADR-0043~0045, `reference/LEGAL_LINES.md`

## 0. 하는 일
K-STAR 수직 측정의 결과를 팬 페르소나의 사전 재료로 묶어 personalab에 보낸다. AI가 추정한 팬 값은 실측과 섞이지 않는 별도 길로 만든다. 가설 HP1~HP10을 사전 등록한다.

## 1. 선행 조건
| 항목 | 필요한 상태 | 막히는 작업 |
|---|---|---|
| ADR-0043·0045 | 채택 | FPWP01·03·04 |
| ADR-0044 | 채택 | FPWP02 |
| K-STAR 수직 측정의 실측 결과 | 대상 1개 이상 | FPWP01의 견본 묶음 |
| personalab의 집단 설명 파일과 문항 | 받음 | FPWP02 |
| D-MOMENT의 팬 질문 묶음 | 견본 1건 | FPWP01의 반입 시험 |
| personalab이 채운 HP1~HP10의 문턱 | 받음 | FPWP04 |
| personalab이 채운 HP11~HP13의 문턱 | 받음 | FPWP05 |

## 2. 순서와 관문
`FPWP01 ─G-FP1→ FPWP02 ─G-FP2`  ·  `FPWP01 ─G-FP1→ FPWP03 ─G-FP3`  ·  `FPWP04 ─G-FP4`(01 뒤 아무 때나)  ·  `FPWP01 ─G-FP1→ FPWP05 ─G-FP5`(응용 지원)

## 3. 공통 절차
기준선 확인(실제 표·파일 이름 보정) → 계획 → 승인 → 스키마·픽스처·반례 → 방화벽 시험 → 최소 구현 → 금지어·정적 검사 → PR. 운영과 내보내기 시작은 별도 승인.

## 4. 금지
공공 측정 층 접근, 순위·점유율·총점·등급, AI 응답 원문 내보내기, AI 추정 값의 실측 혼입, 받는 쪽 식별자의 측정 표 저장, 팬 개인 자료 수신, 차단 우회, 공개 담론 수집, 수집 시작 뒤 사전 등록, 가상 결과로 관문 통과.

## 5. 보고
작업팩마다 바꾼 파일, 시험, 검증기 결과, 관문, 미확인 사항. `traceability/fp_requirements.csv`를 고친다.
