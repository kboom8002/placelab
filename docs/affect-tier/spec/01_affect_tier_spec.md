# 01 · 정동 Tier 규격 — 무엇을 관측하고 무엇을 만들지 않는가
<!-- lint:allow-banned -->

## 0. 적지 않는 것
- 일치 임계, 강도 가중, 밴드 경계 — `sealed/`에만.
- 총점·순위·등급·가중치·목표치 — 필드 자체가 없다(`policy/forbidden_keys.json` 그대로 적용).
- 응답 원문 요약 — 원문은 비공개 전량 보존, 공개 경로엔 판정·`raw_hash`·최소 인용구.

## 1. 관측 단위
| 단위 | 정의 | 테이블(초안) |
|---|---|---|
| 정동 프로브 | 느낌으로 묻는 질문 1개(언어·도메인·대상 유형·기대 축 ≤3) | `kb_probes` (`tier='affect'`) |
| 실행 | 프로브 × 모델 × 웹검색 조건 × 언어 × 시점 | `kb_measurement_attempts` |
| 어구 추출 | 응답에서 꺼낸 정동 묘사 어구와 그 대상(entity) | `kb_answer_assessments.extracted_terms` |
| 매핑 | 어구 → 축 부호·강도(어휘표 버전) | `.mapped_axes`, `lexicon_version` |
| 판정 | 대상의 L2 정본과 대조한 결과 4값 | `.affect_verdict` |

## 2. 자료가 지나는 칸
```
프로브 → 실행(원문 비공개 보존) → 추출(언어 모형, 어구+대상만) → 매핑(공개 어휘표) → 판정(규칙, L2 정본 대조) → 집계(모집단·모델·언어·버전 분리) → 밴드 공표
```
언어 모형이 하는 일은 **추출** 한 칸뿐이다. 추출 결과도 `extracted_terms`로 보존해 재판정이 가능해야 한다.

## 3. 대상 유형
`brand · product · poi · alley · content`. `public_unit`은 **거부**(ADR-0028 §1). 대상은 AEM 레지스트리 항목 URI 또는 `kb_entities`/`kbl_local_shops` ID로 식별하고 `vibespec` 정본이 있어야 판정 가능.

## 4. 측정 조건(필수, 기본값 없음)
`method_version`, `axis_schema_version`, `lexicon_version`, `ai_service`/`model_version`, `web_search`, `language`, `measured_on`. 하나라도 다르면 비교하지 않는다.

## 5. 산출(만드는 것)
- 항목별 판정 분포(4값), 분모 명시.
- 정동 프로브 1~5단 통과율 시계열(주간), 개입 시점 표시.
- 「AI 정동 격차」 밴드(분위), 가나다·코드순 무순위.
- 측정 공백 지도: 느낌 수요(질문)는 있는데 L2 정본이 없는 대상·축.

## 6. 만들지 않는 것
기관·브랜드 총점 · 순위표 · 등급 · "AI 추천 1위"류 문구 · 인과 효과 명칭("발행 덕분에 올랐다") · 미래 예측치 · 사람 좌표.
