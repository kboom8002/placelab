# 개발 작업 지시서
먼저 기존 변경과 실제 호출자를 확인한다. 기준 코드에서 확인한 결함이 이미 수정됐다면 같은 반례로 보호한다. 아래 파일은 수정 출발점이며 실제 경로와 일치하는지 검증한다.

P0는 실측 착수 전, P1은 각 제품 인수 전, P2는 반복 운영 확대 전의 조건이다. 의료 격리는 초기에 걸어 둔다. P01~07과 M01이 확보되면 A01·B01·C01을 병렬 진행한다. P08·09는 세 작업의 공통 완료 조건이다. 담당은 플랫폼팀 P01~05·P10, 연구팀 P06~07, 업종 책임자 A/B/C/M, 운영팀 P08~09다.

## P01 · P0 · 시연과 실측 격리

검토 경로  `app/(org)/kbrandlab/{measurement,questions,canonical,local}/page.tsx, app/api/kbrandlab/local/scan/route.ts`

클린보틀 고정 수치와 2초 타이머를 시연 전용으로 격리한다. LocalRadar 가상 오류와 고정 측정일을 실측 쿼리에서 제거한다. 원천별 저장 공간과 읽기 정책을 분리한다.

**인수 기준**  실측 0건에서 미측정으로 보이고 시연 파일이 섞이면 내보내기가 차단된다.

## P02 · P0 · 연구 설계와 동결

검토 경로  `lib/gap-service/panel-resolver.ts, bsw-wire-translator.ts`

BSW가 승인한 원천·의미군·패널 판본을 읽고 조사 기간·시장·서비스·검색 조건·비용·목표 차이·판정 정책을 동결한다. 키 중복과 미해결 ID를 전송 전에 거른다.

**인수 기준**  같은 계획 재등록은 멱등이고 변경은 새 판본이다.

## P03 · P0 · 실행 원장과 워커

검토 경로  `app/api/v1/probes/route.ts, lib/gap-service/index.ts, lib/kbrandlab/measurement/slot-manager.ts`

실측 대기와 완료를 분리한다. 202는 접수다. 시간창과 모델별 lease, 재시도와 비용 예약, 재시작, 취소, 미시도 사유를 구현한다.

**인수 기준**  대기만으로 완료되지 않는다. 프로세스 중단 뒤 중복 청구 없이 재개하거나 불명 비용을 격리한다.

## P04 · P0 · 다국어와 제공자

검토 경로  `lib/kbrandlab/questions/probe-builder.ts, adapters/, lib/measurement/collector-websearch.ts, provider-bridge.ts`

한영 고정 타입을 레지스트리로 교체하고 ja를 끝까지 보존한다. 제3 서비스는 실제 접근 가능한 제공자를 승인 후 연결한다. 기존 지자체 지시와 텀블러 기본 경쟁사를 신규 경로에서 제거한다.

**인수 기준**  두 서비스를 세 개로 복제할 수 없다. 무유도 본문과 전송 해시가 일치한다.

## P05 · P0 · 채택과 출처 원장

검토 경로  `lib/gap-service/x03-reconciler.ts, lib/jeongdap/source-stages.ts`

첫 유효 응답 선택과 중복 방지를 한 트랜잭션으로 처리한다. 증거를 역참조·재해시하고 검색 목록·본문 링크·표시 인용·실제 지지·원출처를 분리한다.

**인수 기준**  baseline의 채택·중복 반례와 동일 원천 전재 시험 통과.

## P06 · P0 · 사실표와 판독

검토 경로  `lib/measurement/ground-truth-loader.ts, verifier.ts, lib/jeongdap/agreement.ts`

시점별 주장·원천·철회 관계를 만들고 두 판독자와 중재자를 분리한다. 질문 선정과 답안 채점 권한을 분리한다.

**인수 기준**  판독자는 독립적으로 답하고 이견·만료·모순은 보류된다.

## P07 · P0 · 통계 엔진

검토 경로  `lib/jeongdap/stats.ts, stability.ts, lib/kbrandlab/analysis/metrics.ts`

기존 M-01~16을 보존하고 새 지표에 판본을 준다. 의미군 중복·불균등 반복·결측·저표본·동시 비교를 처리한다.

**인수 기준**  0/0은 null, 반례 평균 45%, 구간과 점추정이 같은 추정량을 쓴다.

## A01 · P1 · 디스패치 조사

검토 경로  `lib/kbrandlab/types.ts, reports/templates.ts`

스타 관계·유효 시점과 12종 지표를 도입한다. 02~04를 우선 통합하되 다른 9종도 경계 시험까지 수행한다.

**인수 기준**  편집국이 재계산한 추천률·겹침률과 일치한다.

## B01 · P1 · 뷰티 진단

검토 경로  `lib/kbrandlab/analysis, questions, reports`

제품 판본과 국가별 판매처를 연결하고 6지표를 구현한다. 고객별 오류와 개선 작업을 발행한다.

**인수 기준**  세 카테고리 3개 언어에서 SKU 근거가 연결되고 타 고객 정보가 없다.

## C01 · P1 · 사계 검증

검토 경로  `lib/kbrandlab/local/{types,constants,fact-scanner,shop-matcher,repository}.ts`

사계 코호트를 독립 등록하고 현장 사실표와 시간 제약 검증기를 연결한다. 지점·주차면·경로를 구분한다.

**인수 기준**  필수 조건 하나의 실패를 전체 과업 실패로 판정한다.

## M01 · P0 · 의료 격리

검토 경로  `lib/governance, lib/kbrandlab/local/types.ts`

의료로 분류하면 비공개 정보 품질 검수만 허용한다. 서버에서 실명 추천·순위·홍보용 출력·자동 발송을 막는다.

**인수 기준**  API 직접 요청과 다운로드에서도 모두 차단한다.

## P08 · P1 · 보도·납품

검토 경로  `lib/reports, lib/kbrandlab/reports/templates.ts, app/api/export`

스냅샷 하나에서 공개·고객·감사용 자료를 만든다. 전역 서열화 금지 원칙을 그대로 둔다. 별도 정책 승인 전 순위 출력은 잠근다.

**인수 기준**  근거 없는 차트, 권한 초과, 실측 미승인 파일의 공개가 불가능하다.

## P09 · P1 · 개선과 재측정

검토 경로  `lib/gap-service, lib/jeongdap/did.ts`

BSW에 오류 원인·근거·후속 과제·대조군을 반환한다. 전후 공통 조건만 비교하고 동시 사건과 색인 지연을 저장한다.

**인수 기준**  고객 개선용 질문이 공개 질문을 바꾸지 않는다.

## P10 · P2 · 확장 운영

검토 경로  `lib/governance, app/api/ops`

운영자 경보·배치 재개·비용·만료·철회·지역별 설정 복제를 완성한다. 제주 기준값을 다른 지역 실측값으로 복제하지 않는다.

**인수 기준**  새 지역 복제 시 증거와 통계가 비어 있고 재검증 전 HOLD다.
