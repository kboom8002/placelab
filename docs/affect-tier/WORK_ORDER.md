# 작업 지시서 · kplacelab affect-tier

- 발주: 이상은 (㈜디지털미디어네트워크 대표) · 2026-11-06 · v0.1
- 대상 저장소: `kplacelab` · 문서 세트: `docs/affect-tier/`
- 수행자: kplacelab 팀(AI 페어코더 포함) + AEM 측(계약·레지스트리) + 검토자(독립, INV-06). 작업팩 단위 PR.
- 구속 규칙: `AGENTS.md` INV-1~7, `docs/measurement-spec/README.md` §0(산식 비공개·금지 산출물·규칙 판정·원문 전량 보존), ADR-0025 방화벽, `AGENTS_addendum.md`.

## 0. 하는 일
ADR 세 편(0028~0030) 채택 여부를 먼저 정하고 → 승인된 작업팩만 → 스테이징에서 구현·검증 → 증거와 함께 PR. **공표·수집은 사전 등록·통지 뒤에만.**

## 1. 선행 조건
| 항목 | 상태 요구 | 막히는 작업 |
|---|---|---|
| ADR-0028 채택(대상 층·규칙 판정·밴드) | 채택 | PWP00 전부 |
| ADR-0029 채택(vibespec 정본 L2만) | 채택 | AP-010 |
| ADR-0030 채택(공유 prereg) | 채택 | AP-020 |
| D-P2 어휘표 공개 범위 | 결정 | 어휘표 커밋 |
| AEM 레지스트리(PRD-0) 스테이징 L2 항목 ≥50 | 수신 가능 | PWP01 프로브 연결 |
| K-Brand Lab 질문 코퍼스 접근 | 가능 | H-P3 |

## 2. 순서·게이트
```
PWP00 ──G-P0──▶ PWP01 ──G-P1──▶ PWP02 ──G-P2──▶ PWP03 ──G-P3
```

## 3. 공통 절차
1. 계획 제시(파일·DDL·규격 영향·테스트·되돌리기) → 승인.
2. 규격 먼저: `spec/schema`·`data/codes`·`fixtures`를 `python3 docs/affect-tier/spec/tools/validate_affect.py`로 0 오류. 저장소 `tools/validate.py`와 금지 정책 공유.
3. 테스트 먼저 실패 → 최소 구현 → 통과. 방화벽 불변식 테스트에 정동 열 포함.
4. 스테이징만. 운영·공표는 게이트 뒤 별도 승인.
5. PR 본문: 요구 ID별 명령·환경·결과, negative 실패 확인, 미실행 사유. 문서만 바뀐 작업은 완료 아님.
6. 추적표 `traceability/affect_requirements.csv` 갱신; `docs/11`류 추적 문서가 있으면 행 추가(기존 행 수정 금지).

## 4. 연구·공표 절차(코드와 분리)
- H-P3·H-P2·H-P1·H-P4: PAP → 레지스트리 등록 → 독립 검토 → 동결(hash) → 수집 → 보고. 결과는 통과·실패 무관.
- 실명 브랜드·POI 공표 전 통지·설명 게재권. 밴드·무순위. 프레임 명칭 「AI 정동 격차」 고정, 변주 금지.

## 5. 금지
산식·임계 기재 · 총점·순위·등급 · LLM 판정 · 공공 층 정동 지표 · 공익↔상업 상호 참조 · 원문·사람 데이터 공개 · 사전 등록 없는 수치 공표 · 운영 DB·배포·push(지시 없이).

## 6. 보고
`docs/affect-tier/reports/PWPxx_REPORT.md`: 한 것 / 안 한 것·사유 / 테스트 표 / 다음 조건. 연구: `reports/H-Px_STATUS.md`(hash·상태만, 수치는 ledger).

## 7. 완료 정의
G-P2 통과 + 보고 3편 + 추적표 전 항목 done/deferred. G-P3(유료 프로젝트·PoC)은 수요 확보 뒤 별도.
