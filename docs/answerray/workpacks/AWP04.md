# AWP04 · 처방 실행물과 배포 확인

- 상태: `planned` · 선행: AWP01 게이트 (AWP03 과 나란히 진행 가능. 배포 확인 부분은 AWP02 필요)
- 요구: ARAY-R15 ~ R17 · 게이트: G-A4 (spec/07)
- 범위: P2 · P4 실행물 생성기, 정본 밖 숫자 검사, 개입 기록, 재수집 확인.

## 건드리는 파일

| 파일 | 내용 |
|---|---|
| `lib/maps/signals/artifacts/ledger-guard.ts` | 실행물의 숫자 토큰이 허용된 정본 값 안에 있는지 검사 |
| `lib/maps/signals/artifacts/p2-robots.ts` | 현재 robots.txt + 판정 → 수정안 글 |
| `lib/maps/signals/artifacts/p4-facts.ts` | 정본 버전들 → 정의 목록 HTML + `FAQPage` JSON-LD |
| `lib/maps/signals/artifacts/index.ts` | 생성 → 검사 → `lintMapsCopy` → 해시. 하나라도 실패하면 실행물을 내지 않는다 |
| `lib/maps/signals/repository.ts` | `recordIntervention`, `markDeployed`, `verifyDeployment` |
| `app/api/workspace/artifacts/route.ts` | 구성원 확인 뒤 실행물 생성·배포 표시 |
| `app/(org)/workspace/page.tsx` (또는 하위 컴포넌트) | 처방 카드에 실행물 복사, 배포 표시, 확인 상태 |
| `tests/invariants/answerray-signals.test.ts` | 실행물 통과 1 · 거절 2, 미확인 정본, 위험 가중 제외, 값 일치 |

## 완료 정의

- `fixtures/artifacts/ledger.json` 으로 만든 P4 실행물이 `p4_ok.html` 과 같은 값을 담고, 정본 밖 숫자가 0 이다.
- 반례 두 건을 넣으면 생성 단계에서 실패한다.
- `unreviewed` 정본은 `[확인 필요: 항목명]` 으로 나온다.
- `risk_weight` 가 4 이상인 속성은 실행물에 없다.
- 화면 글의 값과 JSON-LD 의 값이 다르면 생성이 실패한다.
- 재수집에서 `in_raw_text = yes` 면 `verified_crawl_at` 이 채워지고, 아니면 비어 있다. 두 경로 모두 테스트가 있다.
- 실행물 생성에 LLM 호출이 없다.

## 금지

정본에 없는 값, 값의 다듬기·요약·환산, 학습용 수집기 설정의 권고, llms.txt 생성, 효과를 약속하는 문장, 고객 사이트에 대한 직접 쓰기(배포는 고객이 한다), 간극 작업의 자동 종료.

## 되돌리기

새 파일 삭제. `maps_interventions` 에 들어간 행은 추가 전용 규칙이 없으나 지우지 않고 `notes` 에 사유를 남긴다.
