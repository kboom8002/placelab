# 구현 계약과 저장 구조

## 경계
BSW가 질문과 영토·표본·정답표 판본을 소유한다. KPlaceLab은 이를 읽어 봉인한 뒤 실행·판독·통계·증거를 소유한다. DMN이 분석에 서명하고 디스패치가 기사화한다. 고객은 자기 프로젝트의 정제 결과만 본다. 다른 저장소를 동시에 고치지 않고 양측 계약 검사를 만든다.

## 내부 테이블 제안
기존 원장에 같은 키가 있으면 연결한다. 전 테이블에 workspace_id를 넣어 복합 외래키와 행 단위 권한을 적용한다. 첨부 원문은 비공개 저장소에 두고 최소 보유기간과 삭제 책임자를 조사 전에 정한다.

- studies → versions. study_id, revision, owner, vertical, audience, mode, policy_hash, prereg_hash, budget, currency. 승인 뒤 변경 불가.
- families → scenes → probes. family_id는 독립 표집 단위. canonical_question_id, competency_question_id, scene_id, parcel_id, source_event, stratum, language, variant, prompt_hash, hard_conditions, approval. 별도 정답 전용 매핑은 판독자에게만 공개.
- slots. study_version+probe+언어+시장+실제 환경+검색 설정+모델+시간창+반복 번호에 유일 제약. ID와 조합을 둘 다 검사한다. slot_id당 여러 attempts, attempt_no 유일. delivery_id 중복은 payload_hash 비교 후 같은 값만 멱등. adopted=true는 슬롯당 최대 한 건.
- evidence. 저장 참조와 SHA-256, 실제 전송문, 설정, 반환 모델, 검색 도구 이벤트, 시각, 제한 상태. citations에는 claim_id·표시 위치·URL·근거 구간·원천 계보·검수 상태를 둔다. 원본 열람은 감사 로그를 남긴다.
- facts. entity_id, predicate, typed_value, unit, market, valid_from/to, observed_at, expires_at, source_id, reviewed_by, withdrawn_at. 대상과 시점이 다르면 덮어쓰지 않는다.
- verdicts. slot+채택 시도+지표 판본+대상+판독자에 유일 키. 판독 둘과 최종 중재를 분리한다. snapshots는 입력 해시, 코드 판본, 추정량, 수치·근거 연결과 승인 내역을 봉인한다. 이전 판본은 정정 표식을 붙인다.

## 실행
DRAFT → FROZEN → QUEUED → RUNNING → COLLECTED 또는 PARTIAL → REVIEWED → SEALED. 공개 적격성은 별도 속성이다. 취소·예산 중단은 부분 결과와 사유를 남긴다. 미시도나 증거 누락이 남은 상태에서 완전 수집을 선언하지 않는다.

시도 시작 전 비용 상한을 원자적으로 예약한다. 입력·최대 출력·검색 도구·재시도별 단가 판본을 둔다. 단가 불명은 중단한다. 잔액은 한도−확정비−예약비다. 429·일시적 5xx는 상한 안에서 최대 2회 지연 재시도한다. 모델 내부 재시도는 끈다. 정상 거절·미언급은 재시도하지 않는다. 시간 초과 뒤 실제 과금 미상은 정산까지 예약을 유지한다. 이전 시도 미확정 상태에서 나중 결과를 확정하지 않는다.

## HTTP 연계 제안
기존 /api/v1/probes 응답을 깨지 않는다. 신규 내부 /api/kbrandlab/v2/studies 아래에 POST 생성, /{id}/freeze, /{id}/runs, /{id}/review, /{id}/exports를 둔다. GET /{id}/runs/{run}은 실제 상태와 사유별 수를 준다. 실행은 승인된 계획 SHA와 멱등 키를 요구한다. 202 접수, 409 판본·이중채택 충돌, 422 입력 의미 오류, 403 권한·공개정책 차단, 503 원장 장애를 분리한다. 장애 시 가상 성공 금지.

DAV-1 plan/events/verdicts는 dav1/contract를 그대로 따르며 01~12는 스타 전용이다. B·C·M 결과를 스타 번호에 억지로 넣지 않는다. 별도 내부 결과는 contracts/packet.schema.json을 쓰고 상대팀 합의 전에는 서명된 비공개 파일로만 교환한다. 결과 수락과 외부 측정 완료를 구분한다. BSW가 판본·예상 목록·분자·분모·결측·구간·상태를 되읽어 대조해야 왕복 성공이다.
