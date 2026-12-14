# ADR-0041 · 비브랜드 민간 주제 탐색(Topic Exploration) 계약 및 확장 언어 태그(BCP-47) 판본 규칙

- **상태**: 채택
- **일자**: 2026-12-14
- **관련 문서**: `AGENTS.md` INV-7 · INV-11 · INV-18, [`ADR-0025`](./0025-local-radar-smb-discovery-track.md), [`ADR-0031`](./0031-probe-as-service.md), `docs/PRD.md` FR-129, `docs/aeo-sdd/kpl-preflight-v1/KPlaceLab_BSW_Preflight_Work_Order_KO.md` (K01·K03·K08)

## 맥락
1. 현행 `gap-service v1`은 5개 등록 대상 유형(`brand`, `product`, `poi`, `content_set`, `alley`)과 2~5자 언어 태그만 허용하여, 글로벌 K-Food의 `"수입자가 로트 규격을 확인하는 방법"`처럼 특정 대상 브랜드 없이 조건과 출처 공백을 탐색하는 과업과 `zh-Hans`(7자) 스크립트 태그를 수용하지 못했다.
2. 대상 브랜드나 자사 URL이 아직 없는 주제를 억지로 기존 대상 유형에 끼워 넣거나 '노출 0%'·'공급 공백 확정'으로 보고하면 편집·사업 판단을 왜곡한다.

## 결정
1. **비브랜드 주제 탐색 전용 엔드포인트 및 테이블 분리 (`POST /api/v1/explorations`, `svc_topic_explorations`)**:
   - 공공기관 단위(`public_unit`, `lg-*`, `sz-*`, `nat-*`)는 원천 차단하며, 기존 `v1` 대상 5종에도 억지 매핑하지 않는다.
   - 사전 등록 ID(`preregId`), 비식별 질문 목록, 결정 조건표를 입력받되 자연 요청에는 목표 URL·기대 답안을 주입하지 않는다.
   - 출력은 실제로 출현한 출처, 동일 원천의 전재 군집, 누락된 결정 조건, 판정 불가 사유로 제한하며 `self_citation_applicability`를 `not_applicable`로 명시한다. 대상 정본을 등록한 시점 이후에만 자사 인용을 추적한다.
2. **언어 태그 판본 분리 (`v1` 호환 유지 + `v1.1` BCP-47 무손실 지원)**:
   - 기존 `v1`은 2~5자(`ko`, `en`, `ja`, `zh-TW` 등)를 엄격히 유지한다.
   - `x-kpl-contract-version: 1.1` 헤더(또는 `explorations` API)에서는 `^[a-z]{2,3}(-[A-Za-z0-9]{2,8}){0,2}$` 형식(최대 15자)을 허용해 `zh-Hans`, `zh-Hant`, `pt-BR` 스크립트·지역 정보를 자르지 않고 보존한다.

## 근거
- 대상 없는 탐색과 대상 보유 측정을 동일 분모·동일 계약에 섞지 않아야 `'확인 불가'`가 `'노출 0%'`로 둔갑하는 오류를 막을 수 있다.

## 결과
- 사계·제주 직영 허브(등록 대상)와 글로벌 K-Food 비브랜드 탐색(신규 주제)을 모두 불변식 훼손 없이 수용할 수 있다.
