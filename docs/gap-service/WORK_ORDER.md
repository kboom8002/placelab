# 작업 지시서 · kplacelab gap-service

- 발주: 이상은(㈜디지털미디어네트워크 대표) · 2026-11-07 · v0.1 · 대상 `kplacelab` · 위치 `docs/gap-service/`
- 수행: kplacelab 팀(AI 페어코더) + AEM 측(계약) + 독립 검토자 · 작업팩 단위 PR
- 구속: `AGENTS.md` INV-1~7, 규격 §0, ADR-0025·0028~0030(affect-tier) + 0031~0033(이 세트), `AGENTS_addendum.md`

## 0. 하는 일
격차·사전 등록·전후·정정을 aem-pdl에 API로 연다. **요청자를 도메인에 저장하지 않는다.** 공표·편집은 그대로 kplacelab 편집의 일.

## 1. 선행 조건
| 항목 | 상태 | 막히는 작업 |
|---|---|---|
| affect-tier PWP00~03 게이트(또는 최소 PWP01 프로브 셋) | 통과 | PWP04 |
| ADR-0031~0033 채택 | 채택 | 전부 |
| aem-pdl 웹훅 수신 | 스테이징 | PWP04·05 |
| 공유 prereg 레지스트리 스키마(ADR-0030) | 적용 | PWP05 |
| 금지어 사전에 인과 어휘 추가 결정 | 결정 | PWP06 |

## 2. 순서·게이트
`PWP04 ──G-P4──▶ PWP05 ──G-P5──▶ PWP06 ──G-P6` (12월 PWP04 수동 API로 선행 가능, 1~2월 PWP05·06)

## 3. 공통 절차
계획 → 승인 → 스키마·픽스처·반례(`validate_gap.py`) → 방화벽 불변식 테스트에 `svc_*` 포함 → 최소 구현 → Semgrep → PR. 운영·공표는 별도 승인.
## 4. 금지
요청자 식별자의 도메인 유입, 점수·순위·등급·총점, 인과 단정, 공공기관 층 서비스 노출, 편집 결정의 API 변경, LLM 판정(`judged_by=rule` 유지), 사람 좌표.
## 5. 보고
작업팩마다 변경 파일·테스트·validate·Semgrep·게이트·미확인 사항. `traceability/gap_requirements.csv` 갱신.
