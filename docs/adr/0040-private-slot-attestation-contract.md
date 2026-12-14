# ADR-0040 · 민간 위탁 전용 비공개 슬롯별 판독 증표(Slot Attestation v1) 계약

- **상태**: 채택
- **일자**: 2026-12-14
- **관련 문서**: `AGENTS.md` INV-3 · INV-6 · INV-17, [`ADR-0031`](./0031-probe-as-service.md), `docs/PRD.md` FR-126, `docs/aeo-sdd/kpl-preflight-v1/KPlaceLab_BSW_Preflight_Work_Order_KO.md` (K06)

## 맥락
현행 `ProbeResult v1`은 분포(`verdicts[]`), 분위 밴드(`bands`), 분모(`denominators`)만 돌려주어 BSW가 개별 슬롯별 검색 사용·인용·지지·위해·광고 여부를 정산할 근거가 부족했다. 반면 BSW `observation 1.0` payload는 KPL 내부 원천과 독립 계약이므로 외부 옵션(`targetCited=true`)을 그대로 신뢰하거나 기존 스키마를 깨뜨려서는 안 된다.

## 결정
1. **기존 `ProbeResult v1` 및 BSW `observation 1.0` 스키마 불변 유지**: v1 응답에서 개별 문항 사실을 역산하지 않는다.
2. **승인된 민간 의뢰 전용 비공개 슬롯 판독 증표 엔드포인트 신설 (`GET /api/v1/probes/:id/attestations`)**:
   - 원 의뢰 `caller_identity_hash`가 확인된 민간 호출자에게만 슬롯별 5묶음 증표를 반환한다:
     - `execution`: 서비스 내부 결과 참조, 동결 집합 지문, 문항 순번·문항 해시, 채택 시도 번호, 실제 표면·방법 판본, 종결 상태(`answer` | `answer_source_unavailable` | `no_ai` | `normal_decline` | `empty_output` | `unrecognized_format` | `transport_failed`), 시각
     - `adoption`: 채택 시도 ID, 판독 판본, 교체된 종전 기록 참조·사유
     - `search_and_sources`: 검색 사용(`yes` | `no` | `unknown`), 도구 반환 목록 유무, 구조화 인용 존재 여부, 허용된 출처 참조, 대상 URL 일치 여부
     - `content`: 자연 본문 언급(`M`), 개체 식별, 주장 지지 여부(`Mc`) 및 불명 사유(`U`), 사실 일치·누락·오류(`Q`·`H`), 광고 존재·광고만 여부(`A`)
     - `source_control`: 허용된 증거 참조, 확인일·효력 구간, 공개 재조회 확인 여부, 정정 참조
   - **제외 원칙**: AI 응답 원문 전문, 제출자 연락처, 판매자 주문·편집 예산 ID, BSW 테넌트 ID, 공공기관 단위(`public_unit`, `lg-*`, `sz-*`, `nat-*`)는 절대 포함하지 않는다.
3. **기능 플래그 및 채택 슬롯 집합 기반 재집계 (`X-03`)**: `KPL_SLOT_ATTESTATION_ENABLED=false`로 즉시 전달만 중단할 수 있으며, 집계기는 이벤트 도착 횟수가 아니라 고유 채택 슬롯 집합으로 분모·인용을 산출한다.

## 근거
- 실행 증표와 원장 카운팅을 슬롯 ID 집합 기준으로 고정해야 중복 배달·역순 도착·부분 실패 복구 상황에서도 성과 과대 집계를 막을 수 있다.

## 결과
- `X-03` 및 `X-04` 공동 인수 기준을 양 레포에서 동일 값으로 검증할 수 있고, BSW 편집회의가 인용·미열람·오답·미조사를 명확히 분기할 수 있다.
