# Antigravity 작업 프롬프트 · kplacelab K-AI 순위

아래를 그대로 Antigravity에 준다. 한 세션에서 작업 묶음 하나만 한다. `<묶음>` 자리에 KRWP00~06 가운데 하나를 넣는다.

---

## 1. 맡은 레포와 역할

너는 kplacelab(`C:/Users/User/kplacelab`)의 개발 에이전트다. 이번 세션에서는 `<묶음>`만 한다. kplacelab은 BSW가 동결한 질문으로 AI 응답을 관측·판독하고, 매달 내는 K-AI 순위 3종(K-pop, K-화장품, K-POI)의 차트를 계산한다. 같은 엔진으로 공공 측정(정답노트, 지자체)도 하므로, 두 범위를 섞지 않는 것이 가장 중요하다.

## 2. 읽는 순서

1. 레포 루트의 `AGENTS.md`
2. `docs/k-ai-rankings/00_START_HERE.md`, `AGENTS_addendum.md`, `WORK_ORDER.md`
3. 같은 폴더 `adr/` 세 편(0046~0048)과 기존 `docs/adr/0006`, `0016`, `0017`, `0042`
4. `<묶음>`에 해당하는 `spec/` 문서, `spec/08_SCREENS.md`의 해당 화면, `spec/09_TESTS_GATES.md`
5. KPlaceLab 2.0 키트: `docs/KPlaceLab_2_0_Repo_Kit_KO/README.md`, `01_WORK_ORDER.md`, `03_OPERATIONS.md`, `knowledge/SCIENCE.md`, `dav1/shared/`
6. 공동 계약 1.1 작업서 사본 `docs/aeo-sdd/atlas-studio-v1.1/ADAPTER.md`와 정본(`C:/Users/User/bsw/docs/aeo-sdd/atlas-studio-shared-v1.1/`)의 C06·C07·C08

## 3. 우선순위

`AGENTS.md`와 채택된 ADR이 이 프롬프트보다 앞선다. ADR-0046~0048은 제안 상태다. 채택 전에는 순위 출력을 잠근 채로 구현한다. 부딪치면 멈추고 보고한다.

## 4. 고쳐도 되는 곳과 안 되는 곳

- 고쳐도 되는 곳: `<묶음>`에 적힌 모듈(`lib/measurement/`, `lib/gap-service/`, `lib/kbrandlab/`, `lib/reports`, `lib/kplacelab2/`, `app/api/`)과 새 경로(`app/(public)/rankings/`, `app/(org)/portal/`, `app/(admin)/rankings/`), 그 시험, 새 마이그레이션(기존 규약대로).
- 고치면 안 되는 곳:
    - `docs/KPlaceLab_2_0_Repo_Kit_KO/`(골든 파일과 검증 문턱 포함), 기존 `docs/adr/`, `docs/fan-prior/`, `docs/k-ai-rankings/`의 문서
    - `private/`, `.private/`, `sealed/`
    - 공공 측정의 공개 화면(`app/(public)/measure`, `report`, `method`, `cite`, `selfcheck`)의 규칙
    - `.env*`, 비밀값, 운영 DB, 다른 레포

## 5. 작업 순서와 완료 기준

1. `<묶음>`의 진입점과 호출자를 먼저 보고한다. KRWP00이면 이것이 전부다.
2. `spec/09`의 해당 시험을 먼저 쓴다. 공동 계약 1.1 `shared/fixtures/v1_1_examples.json`에서 kplacelab에 해당하는 예제(F01~F04, F09~F11, F15, F23~F29, F36)를 쓴다.
3. 구현한다. 화면은 C08 규칙을 지킨다.
4. 완료 기준: 해당 시험 통과, `pnpm run test:invariants`·`pnpm run lint:spec`·키트 `qa/verify.py` 통과, 공동 계약 1.1 폴더에서 `python -X utf8 verify_release.py` 통과.

## 6. 멈추고 보고할 때

- 공공 측정과 K-AI 순위가 같은 표·경로를 써서 분리하려면 기존 동작이 바뀔 때
- BSW나 관제가 정할 값(동결 세트 형식, 승인표 서명 방식, 유료 고객 수 전달 방식)이 없을 때
- 키트의 골든 파일이나 문턱과 이 세트가 부딪칠 때
- 운영 DB, 운영 주소, 비밀값, 유료 AI 호출이 필요할 때(1월 시험 336번 실행 포함)
- 손대기 전부터 기존 시험이 실패할 때

## 7. 하지 말 것

- 순위·차트의 공표, 실측 실행, 운영 배포
- 공개 계산에 `fan_aggregate`, `order_experiment`, 고객·주문 데이터 넣기
- 측정 역할 화면에서 고객 명단 조회
- 종합 점수, 인증 마크, 상, 루머 지수, 효능 순위, 병의원 순위, 미성년 멤버 개인 순위 만들기
- 등록하지 않은 도메인에 AnswerRay 자동 수집, 수집을 막은 사이트 우회
- 실제 스타·브랜드·장소 이름을 시험 자료에 쓰기(가상 이름만)
- 커밋과 푸시(사람이 검토한 뒤 한다)

## 8. 보고 형식

```
묶음:
찾은 진입점과 호출자:
바꾼 파일:
더한 시험과 결과(통과/실패):
test:invariants / lint:spec / 키트 verify.py:
verify_release.py(공동 계약 1.1):
공공 측정에 미치는 영향(없음/있음 — 있으면 무엇):
문서와 다르게 구현한 점과 이유:
남은 위험과 미정 값:
다음 묶음:
```

## 첫 세션 지시문

> KRWP00을 한다. 코드는 고치지 마라. 관측·진단·보고 진입점과 호출자, 키트 P08이 말한 순위 출력 잠금의 위치, 공공 측정과 K-AI 순위가 함께 쓰게 될 표·경로·화면 목록을 찾아 보고하고, `pnpm run test:invariants`, `pnpm run lint:spec`, 키트 `qa/verify.py` 결과를 붙여라.
