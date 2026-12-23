# Antigravity 마스터 작업 지시 | KPlaceLab 2.0

C:/Users/User/kplacelab에서 작업한다. 문서 위치는 docs/KPlaceLab_2_0_Repo_Kit_KO 이다. 최상위 폴더가 다르면 현재 저장소 docs 아래에서 해당 README와 MANIFEST를 찾아 경로만 맞춘다. 이 저장소에서 실제 구현·검증·인계까지 수행한다. BSW는 계약 확인 대상으로 읽기만 한다.

## 목표
동결된 질문을 실제로 전송하고 응답 증거 한 건에서 최종 리포트까지 검산할 수 있게 하라. 디스패치 K-STAR 12종, K-BEAUTY 3카테고리 6지표, 제주 사계 K-PLACE 6지표와 일정 판정, 의료 비공개 검수 정책을 구현한다. K-STAR 02~04, 뷰티 첫 납품, 제주 1곳의 수직 통합을 먼저 완성하고 나머지 요구사항도 추적하라.

## 실행
1. AGENTS.md와 적용 규칙, git status·HEAD·기존 변경을 읽는다. 가이드 README, 01~03, domains, knowledge, contracts, dav1, qa를 순서대로 확인한다. 사용자 수정·기존 지자체 공표 금지·원문 보호·고객 분리를 보존한다. 기준 379b37f 이후 변경은 먼저 확인한다. 문서만 추가하고 종료하지 않는다.
2. python docs/KPlaceLab_2_0_Repo_Kit_KO/qa/verify.py --schema 및 node --experimental-strip-types docs/KPlaceLab_2_0_Repo_Kit_KO/qa/baseline.mjs 실행. Node 24와 jsonschema 사용 가능 여부를 확인한다. baseline의 RED는 고쳐야 할 기존 동작이다. RED가 실행 오류인지 잘못된 채택인지 구별하라. 예외 거부는 타입과 사유를 테스트한다. 공통 원본을 바꾸지 말고 실제 제품 회귀 테스트를 먼저 작성하라.
3. 01_WORK_ORDER의 14개 작업을 체크리스트로 만들고 P01~P07·M01부터 구현한다. 시연과 운영 저장·실행·화면을 격리하고 실제 요청이 없으면 완료를 표시하지 않는다. 재시도·비용 예약·승인·보류·마이그레이션과 되돌리기를 검증한다. 기존 DAV-1 외부 계약을 유지하고 신규 산업 결과에는 별도 판본을 사용한다.
4. A01·B01·C01 및 P08~P10을 진행한다. CSV 입력→연구 동결→실행→증거와 정답 판독→집계→역추적→내보내기→재측정을 실제 UI와 API에 연결한다. 공개 조사와 고객 진단은 격리한다. 원자료 없이 고정값을 채우거나 제3 모델을 복제하지 않는다. 제품 단위로 커밋 가능한 크기마다 결과를 검토한다.
5. qa/acceptance.csv 복사본과 DAV-1 G01~16에 실제 테스트 경로, 명령, 결과, 증거를 채운다. 기존 테스트와 신규 반례, 타입 검사·빌드·권한·한국어 영어 일본어 UI·복구 시험을 수행한다. 비밀정보·개인정보와 원문은 커밋하지 않는다. 운영 DB 변경·배포·외부 발송·보도는 하지 않는다.
6. 실제 측정은 이미 승인된 비공개 환경·한도·대상에서만 두 문항을 먼저 왕복한다. 이 문구 자체가 유료 본조사 승인은 아니다. 키·비용·BSW 실연결·현장 증거가 없으면 오프라인 구현과 대역 검증을 끝까지 완료하고 각 LIVE 항목을 BLOCKED로 남긴다. 합성 입력으로 운영 통과를 선언하지 않는다.
7. docs/KPlaceLab_2_0_Evidence/에 STATUS.md, acceptance.csv, TEST_RESULTS.md, HANDOFF.md, ROLLBACK.md, 프로젝트별 decision.json을 작성한다. 작업 ID별 미완과 재현 절차를 빠짐없이 적는다. 기술 상태 NOT_RUN / OFFLINE_PASS / LIVE_VERIFIED / BLOCKED와 공표 상태 HOLD / DESCRIPTIVE / COMPARABLE / RANK_ELIGIBLE을 구분한다. 자가 승인하지 않는다. 마지막에 변경 파일, 테스트 결과, 실제 관측 수, 비용, 배포 여부와 다음 조치를 한국어로 요약한다.
