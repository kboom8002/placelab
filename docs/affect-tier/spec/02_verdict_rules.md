# 02 · 정동 일치 판정 규칙 (산식 없음)

## 1. 입력
- `extracted_terms[]`: 추출된 어구(원문 표기, 언어, 대상 entity 참조, 부정어 여부 `negated`).
- 어휘표 `affect_lexicon.<lang>.v*.json`: 어구 → `{axis_key, sign(+|-), strength(weak|strong)}` 목록. 미등록 어구는 매핑 없음.
- 대상의 `vibespec` 정본: 12축 `{mean, sd, n}`, `conformanceLevel ∈ {L2, L3}`.

## 2. 절차(규칙)
1. 대상에 `vibespec` 정본이 없으면 → `unmeasurable`. 끝.
2. 매핑된 축이 하나도 없으면 → `unspecified`. 끝.
3. 축별로 **부호 일치**를 본다: 어휘 부호와 정본 `mean`의 부호가 같고 `|mean|`이 임계(sealed) 이상이면 그 축은 일치, 부호가 반대이고 `|mean|` 임계 이상이면 불일치, `|mean|`이 임계 미만이면 "중립 영역"으로 축 판정 보류.
4. 축 판정들을 합쳐 `match`/`mismatch`를 정하는 **집계 규칙**(몇 축 중 몇 축, strong/weak 처리)은 sealed. 저장소에는 "다수 일치 → match, 다수 불일치 → mismatch, 그 외 → unspecified" 수준의 **서술**만 둔다.
5. 부정어(`negated=true`)는 부호를 뒤집는다. 비교 표현("…보다 조용하다")은 매핑하지 않는다(`unspecified`).
6. `sd`가 큰 축(임계 sealed)은 판정에서 제외하고 `excluded_axes`에 기록한다.

## 3. 출력 레코드 (`affect_verdict.schema.json`)
`result ∈ {match, mismatch, unspecified, unmeasurable}`, `axis_results[]`(축·부호·판정), `excluded_axes[]`, `judged_by: "rule"`, `lexicon_version`, `axis_schema_version`, `method_version`, `vibespec_ref`, `judged_at`. **점수·확률 필드 없음.**

## 4. 재현
같은 `extracted_terms`·어휘표 버전·정본 버전·sealed 버전이면 같은 판정. 재호출의 동일 응답은 보장하지 않는다(INV-12).

## 5. 어휘표 운영
- v0.1은 초안(한·영 각 30~40어). 승격은 H-P4(어구 500 × 평정자 n≥10, 매핑 일치율 기준 sealed) 통과 후.
- 어휘는 축 1~2개까지만 매핑. 가치 판단 어휘("최악", "열등")는 어휘표에 넣지 않는다(판정 대상이 아니라 린트 대상).
- 언어별 분리, 번역으로 만들지 않고 각 언어 코퍼스에서 뽑는다.
