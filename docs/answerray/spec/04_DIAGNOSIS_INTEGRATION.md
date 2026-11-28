# 04 · 원인 진단 결합

ADR-0036 의 구현 명세. 정본은 `reference_lens1.py` 의 `to_cause_signal` · `diagnose_tri` 와 사례 11건이다.

## 1. 신호 → 원인 신호 3값

| 원인 신호 | `yes` | `no` | `unknown` |
|---|---|---|---|
| `hasCanonicalWebPage` (1단계) | 정본 `source_url` 이 200 | 404 · 410 | 요청하지 못했거나 그 밖의 상태 |
| `isCrawlAccessible` (2단계) | 200 이고 `robots_search_index` 가 `open` · `no_file` 이며 막는 사유 없음 | 막는 사유가 하나라도 있음 | 그 밖 (robots 판정 불가, 본문 미수집) |
| `isCapturedInSearchCandidates` (3단계) | 측정 관측의 인용에 공식 도메인이 있음 | 관측이 있는데 공식 도메인 인용이 없음 | 관측 없음 |
| `isMachineParseableHtmlOrJsonLd` (4단계) | 모든 정본의 `readable_as_text` 가 `yes` | 하나라도 `no` | 정본이 없거나 하나라도 `unknown` |
| `isFreeOfOutdatedConflict` (5단계) | 모든 정본의 `stale_prev_value_present` 가 `no` | 하나라도 `yes` | 그 밖 |

2단계를 막는 사유 (`crawlBlockReasons`):

| 사유 | 조건 |
|---|---|
| `robots_search_blocked` | `robots_search_index` 가 `blocked_all` 또는 `blocked_selective` |
| `noindex` | `noindex` 가 참 |
| `http_error` | 상태가 200 · 404 · 410 이 아님 |
| `js_only_shell` | `spa_shell_suspected = yes` |

3단계는 렌즈 1 이 만들지 않는다. `MapsObservation.citations` 의 `domain` 이 엔티티의 `officialDomains` 에 속하는지로 낸다. 검색 도구가 돌려준 후보 전체(`toolSources`)는 MAPS 관측에 없으므로 "인용됨"으로 대신한다. 실제 후보 포착보다 좁은 신호다. `[한계]`

## 2. 진단 규칙

1. 1단계부터 5단계까지 순서대로 본다. 5단계는 대표 판정이 `outdated` 면 `no` 로 본다 (기존 동작).
2. `unknown` 은 건너뛰되 `unknownStages` 에 넣는다.
3. 처음 만난 `no` 가 병목이다. 다만 **2단계가 `no` 인데 3단계가 `yes` 면** 병목으로 보지 않고 `notes` 에 `s2_declared_block_but_captured` 를 넣은 뒤 계속 간다.
4. `no` 없이 끝나면 6단계다.
5. 근거: 병목 앞의 `unknownStages` 가 비었으면 `observed`, 아니면 `partly_assumed`. 6단계인데 `unknownStages` 가 있으면 `undetermined`.

| 사례 | 원인 신호 (1~5단계) | 결과 |
|---|---|---|
| `ok_ssr_table` | yes · yes · yes · yes · yes | S6 · observed |
| `spa_shell` | yes · no(js_only_shell) · no · no · yes | S2 · observed |
| `image_price_poster` | yes · yes · yes · no · yes | S4 · observed |
| `schema_old_value` | yes · yes · unknown · yes · no | S5 · partly_assumed |
| `stale_page` | yes · yes · yes · yes · no | S5 · observed |
| `noindex_meta` | yes · no(noindex) · no · yes · yes | S2 · observed |
| `robots_search_blocked_but_captured` | yes · no(robots) · yes · yes · yes | S6 · observed + 주석 |
| `robots_disallow_self` | unknown · no(robots) · no · unknown · unknown | S2 · partly_assumed |
| `robots_5xx` | 전부 unknown | S6 · undetermined |
| `not_found_404` | no · unknown · no · unknown · unknown | S1 · observed |
| `contrast_statement` | yes · yes · yes · yes · yes | S6 · observed |

## 3. 코어 변경 (AWP03)

`lib/maps/core/cause-diagnosis.ts`:

```ts
export type CauseTri = 'yes' | 'no' | 'unknown';
export type CrawlBlockReason = 'robots_search_blocked' | 'noindex' | 'http_error' | 'js_only_shell';
export type MapsDiagnosisBasis = 'observed' | 'partly_assumed' | 'undetermined' | 'seed';

export interface CauseSignalInput {
  hasCanonicalWebPage: boolean | CauseTri;
  isCrawlAccessible: boolean | CauseTri;
  isCapturedInSearchCandidates: boolean | CauseTri;
  isMachineParseableHtmlOrJsonLd: boolean | CauseTri;
  isFreeOfOutdatedConflict: boolean | CauseTri;
  crawlBlockReasons?: readonly CrawlBlockReason[];
  sampleVerdict?: MapsVerdict6Way;
}

export interface CauseDiagnosisResult {
  // 기존 필드 그대로
  diagnosisBasis: Exclude<MapsDiagnosisBasis, 'seed'>;
  unknownStages: MapsDiagnosisStage[];
  notes: Array<'s2_declared_block_but_captured'>;
}
```

- 불리언은 `true → 'yes'`, `false → 'no'` 로 바꿔 받는다. 불리언만 넣으면 결과의 단계는 지금과 같다. **예외는 하나**: 2단계 `false` + 3단계 `true` 조합은 이제 2단계가 아니라 다음 단계로 간다. 2026-11-28 에 읽은 범위(`tests/invariants/maps-invariants.test.ts`, `lib/maps/core/index.ts`)에는 이 조합이 없다. 다른 호출부가 생겼는지 계획 단계에서 다시 확인하고, 있으면 테스트를 고치기 전에 보고한다.
- `MapsGapTask` 에 `diagnosisBasis` · `unknownStages` · `diagnosisNotes` · `signalIds` 를 더한다. `buildMapsWorkspaceSnapshot` 의 시드 경로는 `diagnosisBasis: 'seed'` 를 넣는다.
- `computeGapPriority` 의 `feasibility` · `cost` 는 지금처럼 단계의 기본값을 쓴다. `undetermined` 일 때는 우선순위를 내되 화면에서 처방 대신 확인하지 못한 단계를 보여 준다.
- 코어는 `lib/maps/signals` 를 가져오지 않는다. 신호 → 3값 변환은 `lib/maps/signals/to-cause-signal.ts` 가 하고, 호출하는 쪽(API)이 둘을 잇는다.

## 4. 화면 (AWP03)

`/workspace` 의 간극 작업 카드에 더한다.

- 근거 한 줄: `diagnosis.basis.*`
- 확인하지 못한 단계가 있으면 그 단계 이름 목록
- 2단계 사유와 `s2_declared_block_but_captured` 주석
- 신호 카드: 수집 시각, `method_version`, 항목별 상태(`signal.*`), 한계 문구 `limit.lens1` · `limit.no_promise`
- 시드에서 온 값에는 `diagnosis.basis.seed` 를 붙인다

합산 값, 색으로 매긴 서열, 다른 테넌트와의 비교를 두지 않는다. 문구는 모두 `ui_copy.ko.json` 에서 가져온다.

## 5. 조회 경로의 권한

신호를 돌려주는 API 는 요청 사용자가 그 테넌트의 구성원인지 확인한 뒤에만 서버 역할로 읽는다. `tenantId` 를 쿼리에서 받아 그대로 쓰지 않는다 (WP00 F-3).
