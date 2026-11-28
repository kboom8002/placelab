# AWP03 · 진단 결합 — 3값과 관측 우선 (ADR-0036)

- 상태: `planned` · 선행: AWP02 게이트
- 요구: ARAY-R11 ~ R14, R19 · 게이트: G-A3 (spec/07)
- 범위: 코어의 원인 진단을 3값으로 넓히고, 신호를 원인 신호로 바꾸는 변환기와 워크스페이스 표시를 더한다.

## 건드리는 파일

| 파일 | 내용 |
|---|---|
| `lib/maps/core/cause-diagnosis.ts` | 3값 입력, `unknownStages` · `diagnosisBasis` · `notes`, 관측 우선 규칙 (spec/04 §2 · §3) |
| `lib/maps/core/types.ts` | `MapsGapTask` 에 `diagnosisBasis` · `unknownStages` · `diagnosisNotes` · `signalIds` |
| `lib/maps/core/gap-engine.ts` | 진단 결과의 새 필드를 간극 작업으로 전달 |
| `lib/maps/core/index.ts` | 시드 경로에 `diagnosisBasis: 'seed'` |
| `lib/maps/signals/to-cause-signal.ts` | PageSignal + FactResult[] + 관측 → 3값 원인 신호 |
| `app/api/workspace/signals/route.ts` | 구성원 확인 뒤 신호와 진단 근거를 돌려준다 |
| `app/(org)/workspace/page.tsx` (또는 그 하위 컴포넌트) | 진단 근거, 확인하지 못한 단계, 신호 카드, 한계 문구 (spec/04 §4) |
| `lib/maps/signals/copy.ts` | `ui_copy.ko.json` 을 읽어 내보낸다 |
| `tests/invariants/answerray-signals.test.ts` | 사례 11건의 `cause_signal` · `diagnosis` 대조, 가져오기 방향 |
| `tests/invariants/maps-invariants.test.ts` | **고치지 않는 것이 기본이다.** 타입 변경으로 컴파일이 깨지는 곳만, 사유를 보고하고 고친다 |

## 완료 정의

- 3값 진단이 사례 11건의 `expected.json` 과 같은 `diagnosisStage` · `diagnosisBasis` · `unknownStages` · `notes` 를 낸다.
- 불리언만 넣었을 때 MG-1 ~ MG-8 이 그대로 통과한다.
- 워크스페이스의 시드 간극 작업에 `[예시]` 표시(`diagnosis.basis.seed`)가 붙는다.
- `undetermined` 인 간극 작업은 6단계 처방 대신 확인하지 못한 단계를 보여 준다.
- 신호 조회 API: 비로그인 401, 비구성원 403, 구성원은 자기 테넌트만.
- `lib/maps/core/**` 가 `lib/maps/signals` 와 `lib/maps/billing` 을 가져오지 않는다.

## 금지

진단 단계 값(`S1` ~ `S6`)의 종류 변경, `prescription_code` 대응 변경, 합산 값·색 서열 표시, 문장을 코드에 직접 쓰기, 결제 상태 조회, `tenantId` 를 쿼리에서 받아 검사 없이 쓰기.

## 되돌리기

코어 네 파일은 한 커밋으로 묶어 되돌릴 수 있게 한다. DB 열(`diagnosis_basis` 등)은 AWP01 에서 이미 더했고 기본값이 있어 코드만 되돌려도 동작한다.
