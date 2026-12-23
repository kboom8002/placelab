# KPlaceLab 2.0 | 실측과 납품을 위한 개발 패키지
2026-12-18 · DMN 제품·연구·QA 담당자용 · 기준 kplacelab 379b37f / bsw 4063015

목표는 편집국과 고객이 수치 하나를 선택하면 그 근거와 한계까지 확인하는 것이다. 완료 단위는 기능 수가 아니라 같은 원자료에서 양 팀이 같은 판단을 재현한 조사 한 건이다. 이 번들은 구현 지시와 독립 검산 자료다. 현재 상태는 실측 미수행, 공표 HOLD다.

## 첫 실행
압축 최상위 폴더를 C:/Users/User/kplacelab/docs/ 아래에 둔다. 프로젝트 루트에서 다음 순서로 시작한다.

1. python docs/KPlaceLab_2_0_Repo_Kit_KO/qa/verify.py — 네트워크 없는 자료·산식 검산. Python 3.10 이상. 스키마까지 검사하려면 jsonschema 4.18 이상을 갖춘 환경에서 --schema를 붙인다.
2. node --experimental-strip-types docs/KPlaceLab_2_0_Repo_Kit_KO/qa/baseline.mjs — Node 24 기준 기존 함수에 반례를 재생한다. 첫 실행 시 일부 RED가 예상된다. 운영 요청이나 DB 변경이 없다.
3. ANTIGRAVITY_KO.md를 작업 에이전트에 전달한다. 01_WORK_ORDER.md의 공통 결함을 먼저 고치고 세 산업의 작업을 병행한다.
4. qa/acceptance.csv를 복제하고 실제 테스트 ID·증거를 채운다. templates/에 실행별 사본을 만든다. 원본 골든 파일과 검증 문턱을 자신에게 맞춰 수정하지 않는다.

## 문서 적용 순서
저장소 운영·보안 원칙을 보존한다. DAV-1은 BSW와의 기존 교환 규약이며 dav1/에는 원래 규약과 검산 파일을 보존했다. 새 계약은 KPlaceLab 내부 확장안이다. 합의 없는 외부 필드 변경은 금지한다. K-STAR 산식은 dav1/shared, B와 C는 domains/, 공통 추론과 발행은 knowledge/와 qa/를 적용한다. 불일치는 두 판본을 병기하고 해당 집계만 보류한다.

- 01~03 문서는 작업 순서, 데이터 흐름, 운영 화면을 정의한다.
- domains는 산업별 측정 설명서, knowledge는 연구와 판정 규칙, contracts는 프로그램용 규격이다.
- fixtures는 가상의 교육·회귀 자료다. assets는 실제 조사 준비용 양식과 산출물 예시다.
- QA 검산 통과와 실제 서비스 인수는 구분한다. 유료 호출·보도·운영 배포에 대한 승인을 이 번들이 부여하지 않는다.
