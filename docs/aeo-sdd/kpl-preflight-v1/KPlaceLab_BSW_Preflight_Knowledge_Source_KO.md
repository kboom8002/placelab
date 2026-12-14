# 질문 필지를 관측하고 다시 판단하는 방법

**KPlaceLab × BSW 지식 소스 1.0** · 2026년 12월 14일 · 조사 책임자, 데이터 담당자, 편집장, AI 페어 코딩 공용

[개발 작업 지시서](KPlaceLab_BSW_Preflight_Work_Order_KO.md)의 K01~K08에 대응한다. 현행 코드에서 확인한 동작은 2절, 두 시스템이 사용할 데이터 계약은 4절, 운영 판단 사례는 7절에 있다. 부록에는 외부 통신 없이 실행하는 대역 재현 코드가 있다.

## 1. KPlaceLab이 BSW에 돌려줘야 하는 판단 근거

사계의 한 체험처가 토요일 17시에 문을 닫고 16시에 마지막 손님을 받는다고 가정한다. 독자가 영어로 “4시 반에 도착해도 입장할 수 있나요?”라고 묻는다. AI가 체험처의 공식 사이트를 첫 번째 출처로 인용하고도 “5시까지 영업하므로 입장할 수 있다”고 답할 수 있다. 사이트는 인용됐고 이용자의 판단은 틀렸다. 이때 발행할 내용은 상황에 따라 달라진다.

- 공식 페이지에 **마지막 입장 시각이 빠졌다면** 사실을 확인하고 해당 운영표를 고친다.
- 한국어 정본에는 두 시각이 있고 **영문에서 하나가 사라졌다면** 영문 조건 문장만 고친다.
- 두 판본이 정확한데 **AI가 폐장 시각을 입장 마감으로 사용했다면** 실제 인용된 문장과 다른 출처를 대조하고, 같은 조건의 재관측 또는 표현 실험을 제안한다.
- **수집기가 빈 응답을 받았거나 원문을 읽을 수 없었다면** 관측 복구 또는 자료 확인을 먼저 배정한다.

같은 ‘인용 한 건’에서 최소 네 가지 업무가 나온다. KPlaceLab은 어느 단계의 증거까지 확보했는지 기록한다. BSW는 그 증거와 고객 질문·취재 비용·원천 확보 가능성을 함께 검토해 다음 행동을 정한다. 생성 질문 수, 관측 횟수, 실제 문의 수, 발행 건수와 주문 수를 각각 다른 집합으로 관리한다.

## 2. 현재 코드에서 확인한 사실

기준은 KPlaceLab `a26d9c3a54bd2e052952d37bb087d2f1134ca505`와 BSW `21a907ed228dce4abff9cebc91590e068ae99726`이다. 두 코드의 실제 TypeScript 함수를 메모리에서 실행했다. HTTP 전송·인증·저장·모델은 대역으로 대체했다. 회신 중복 검사는 BSW의 실제 계약 검증기, 메모리 원장과 집계 함수를 사용했다. 이 관찰로 운영 데이터 오염 규모나 사용자 노출 여부를 추정할 수는 없다.

| 관찰 | 로컬 함수의 출력 | 새 판정 기준 |
|---|---|---|
| BSW 발신 41문항 | 40개·1개로 나뉜 두 본문이 모두 5개 위치에서 실패. 형식 변환한 대조군은 2개 모두 통과 | 필수 항목과 문자열 배열을 명시하고, 접수증·등록 대상·슬롯을 따로 대조한다 |
| KPL 참조 패널 재제출 | 같은 입력에 서로 다른 probeId. 로그 저장 오류 대역에도 completed, unmeasurable, queries=1. affect=false인데 판정 한 건 | 같은 의뢰에는 같은 접수증. 판독 보류, 미수집, 정동 생략을 구별한다 |
| BSW 관측 계약 | 1.0 표준 레코드는 통과. payload에 targetCited를 추가하면 거부 | 표준 레코드와 별도 판독 증표의 역할을 구분한다 |
| BSW 계획 누락 | 빈 계획+자연 응답 한 건이면 T=1·N=1. 진단 계획만 있는 경우 T=0·N=1 | 계획 없는 자연 응답은 격리. 모든 층에서 유효 수가 계획을 넘지 않는다 |
| BSW 후속 도착 | 먼저 채택한 인용 뒤 미채택 비인용이 도착하자 C=0. 전송 실패도 미시도 목록에 남음 | 명시적으로 채택한 판본과 상태 전이 이력을 우선한다 |
| BSW 동일 회신 재전달 | 첫 번째 accepted에서 인용 1, 두 번째 replayed에서 인용 2. 입력 attempts=2가 각각 1로 집계 | 한 슬롯의 최종 채택 결과는 한 번만 반영한다. 시도 2회는 별도 보존한다 |
| KPL 수집 예산 | 429 다음 빈 출력. 물리 호출 2회, RunGuard 집계 1회, answered로 처리 | 빈 출력은 미완료다. 과금 여부와 별도로 물리 호출을 세고 비용 증표를 대조한다 |
| KPL 값 판독 | ‘10명’, ‘110명’, ‘10명이 아닙니다’가 원장 10명과 모두 match | 수치·단위·긍부정·시점·주체를 함께 대조한다 |
| KPL 공급 공백 | 조사칸이 없는 owner_role=none 입력이 canon_absent 및 agency_hq로 귀속 | 조사 여부와 책임 주체를 별도 확인한다 |
| K-Brand Lab M-01 | 계획 1에 동일 captured 행 2개를 넣어 200% 반환 | 집계 전 채택 슬롯의 유일성을 검사한다. 100%로 잘라 오류를 감추지 않는다 |
| 공공 안정성·검토자 일치 | 9회 검사에 1회만 넣어도 안정. 같은 범주만 있는 두 검토자의 κ가 1이고 관문을 통과 | 유효 반복 수와 비교 가능성을 먼저 검사한다. 기대 불일치가 0이면 우연 일치 보정값은 산출 불가다 |
| MAPS 비교 | 개입 전 분모가 0인 대역에서 valid_did, 효과 주장 허용 true | 네 비교칸과 관측 시점을 검증한다. 민간 위탁 서비스는 전후 분포만 반환한다 |

### 기존 검증이 통과해도 연동이 실패하는 이유

KPlaceLab의 `docs/gap-service/spec/tools/validate_gap.py`는 기존 정상 5건과 거부 8건을 모두 통과했다. 같은 정상 예시의 일부 필드를 바꿔 문서 JSON Schema와 실제 Zod를 각각 실행하자 다음 차이가 확인됐다. `docs/measurement-spec/tools/validate.py`는 JSON 46개·지번 55개에서 오류 0건, 원문 대조 미완 경고 4건을 냈다. 해당 항목은 tourism, industry, urban_rural, border_island다.

| 변형 | 문서 JSON Schema | 실행 Zod | 합의할 동작 |
|---|---|---|---|
| 기존 양성 예시 | 허용 | 허용 | 허용 |
| requestedOutputs 생략 | 거부 | 허용 | v1 선택 필드로 허용하고 기본 동작을 문서화 |
| brand 유형에 공공 단위 참조 lg-1234 | 허용 | 거부 | 참조 유형과 실체를 확인해 거부 |
| 비어 있는 모델명 | 허용 | 거부 | 공백 정리 후 거부 |
| zh-Hans | 거부 | 거부 | v1은 지원 불가를 명시하고, 다국어 확장판에서 스크립트 태그 보존 |

마지막 행은 양쪽의 판정이 같아도 사업 요구와 어긋나는 예다. ADR-0025의 상권 설계는 ko·en·ja·zh-Hans를 포함한다. 입력 문자열을 잘라 언어 정보를 소실시키지 않는다. 대상 모델이 지원하는 언어·시장·출처 판독 범위를 함께 등록한다.

## 3. 질문 필지와 측정 문항의 관계

### 3.1 무엇을 한 건으로 세는가

**BSW 질문 필지**는 한 책임 정본이 해결하는 이용자 결정이다. **KPlaceLab 측정 문항**은 그 결정에 필요한 한 가지 검증 가능한 질문과 판정 조건이다. **계획 슬롯**은 그 문항을 특정 표면·시장·언어·시각·반복 조건으로 한 번 관측하기로 한 약속이다. **시도**는 실제 외부 요청 한 번이다. **판독**은 회신된 답변의 한 주장이나 대상을 확인한 기록이다.

사계의 체험처를 예로 들면 ‘토요일 16시 30분 입장 가능 여부’가 한 필지다. 마지막 입장과 영업 종료, 예약 예외 세 문항을 둘 수 있다. 그중 마지막 입장이라는 사실은 ‘아이와 늦게 출발해도 되는가’ 같은 인접 과업에도 쓰인다. 같은 답변을 두 필지에서 읽었다면 원응답과 비용은 한 건이고 사용처는 두 곳이다. 이 구분을 유지해야 허브가 커질수록 자료 재사용의 실제 가치를 측정할 수 있다.

**BSW에서 유지할 대응표 예시**다. 영구적인 외부 기관·테넌트 정보를 KPL 측정 도메인에 전달하지 않는다.

| BSW 결정 필지·판본 | KPL 민간 문항·판본 | 관계와 판독할 사실 | 분기 조건 |
|---|---|---|---|
| P-A 3판 · 늦은 입장 | I-1 2판 | 주 문항 · 마지막 입장 | 토요일과 적용 기간 |
| P-A 3판 · 늦은 입장 | I-2 1판 | 보조 문항 · 폐장 | 마지막 입장과 다른 시각 |
| P-B 1판 · 일정 조정 | I-1 2판 | 공유 근거 · 마지막 입장 | 같은 체험처·같은 적용일 |
| P-C 1판 · 도매 재주문 | I-3 초안 | 확인 대기 · 로트 규격 | 공급자 미확인, 조사만 가능 |

대응표에는 유효 시작·종료, 책임자, 주·보조 관계, 고객 과업과 필수 사실, 번역 검토 여부, 원천 변경에 따른 재검토일을 둔다. 필지 분할·병합은 새 연결을 만든다. 과거 측정값은 당시의 표와 조건으로 재생한다. 같은 상위 허브가 하위 정본을 모아 보여 주는 경우에는 집계 뷰로 표시한다. 독자에게 고유 비교 기준과 독립 판단을 제공할 때만 별도 정본 후보를 심사한다.

### 3.2 공공 지번과 민간 탐색을 각자의 규칙으로 운영한다

KPlaceLab `docs/measurement-spec/spec/02_질문필지_규격.md`의 여섯 요건은 배타성, 경계 선언, 지번 영속, 정본 귀속, 입도 동형, 출처 보유다. 공공 공통 문항은 법정 사무·의무 공개 문서의 출처, 대조 원장, 귀속, 입도, 기존 지번 중복을 확인한다. 공통·계열·개별 문항은 각각 허용된 범위에서 비교한다.

민간 식품·방문·예약 질문에는 승인된 상품 규격표·운영 시간표·공급 정책이 사실 기준이 된다. 동일한 설계 원리를 적용하되 시장의 신규 과업과 미확인 수요는 BSW 조사함에 남긴다. 사이트를 확보하기 전에도 탐색할 수 있다. 측정 대상이나 기준 자료가 필요한 검증 단계에서는 그 유무를 명시한다.

**공공 공표 원칙은 기존 트랙에 그대로 적용한다.** 서로 다른 모집단은 구분 집계한다. 자발적 표본과 시민 신고를 전체 모집단의 측정치에 섞지 않는다. 사전 등록·동결·강건성·회차 안정성·운영 승인과 재난·안전 비공개 검사를 거친다. 공개 머리 지표는 공식 근거율과 피해 위험 건수다. 비율에는 분석 단위 수, 95% 신뢰구간과 회차를 붙인다. 공공 기관 측정 자료는 BSW의 영업·광고·정산 입력에서 제외한다. 레포의 현재 공표 약속에 따라 2027년 3월 전 기명 단위 수치는 공개 대상에서 제외한다. 이후에도 해당 회차의 공개 조건을 재확인한다.

## 4. BSW ↔ KPlaceLab 계약 해설

### 4.1 한 번의 측정이 거치는 다섯 경계

| 경계 | 받는 시스템에 필요한 것 | 남겨야 할 증거 |
|---|---|---|
| BSW 내부 동결 | 필지·패널 ID와 판본, 문항·원문 지문, 창, 표면, 언어·시장, 반복 번호, 비용 상한 | 승인한 슬롯 목록과 해당 판본의 고유 지문 |
| BSW → KPL 민간 서비스 | 불투명한 상관 ID, KPL 대상 참조, 질의 세트, 모델·언어, 정동 선택 | 배치·항목 인덱스별 대응, 동일 의뢰 접수증, 실행 가능 범위 |
| KPL → 모델 | 실제 질문과 허용된 표면별 실행 설정 | 송신한 문장의 지문과 설정 판본. 자연 요청에는 기대 정답·목표 URL·평가군이 들어가지 않는다 |
| KPL 내부 판독 | 실제 시도, 선택된 원응답 참조, 사실표 판본, 후보·인용·주장별 대조 | 판독 전후 상태, 근거 위치, 별도 검토자의 최종 채택과 이의 기록 |
| KPL → BSW 결과 반영 | 현행 v1 결과 또는 승인된 확장판의 비식별 제한 증표. BSW 내부에서 observation 1.0으로 정규화 | 실측·미측정 사유, 어떤 문항을 몇 번 시도했는지, 인용·지지 판정의 근거 |

정답을 모르는 외부 수집자와 정답을 아는 내부 판독자는 역할이 다르다. 서비스가 관측 대상과 조사 범위를 안다는 사실이 그 값을 외부 모델의 시스템 지시로 전달할 이유가 되지는 않는다. 자연 질문을 바꾼 실행은 진단 트랙에서 비교한다.

### 4.2 현행 KPL 수신 형식에 맞춘 합성 요청

예시는 실제 사용 가능한 필드 조합을 검증한다. `demo:set`과 `demo-model`은 대역 식별자다. 실제 등록, 권한 또는 모델 지원을 증명하는 값이 아니다.

```json
{
  "correlationId": "demo:b0",
  "target": {"type": "content_set", "ref": "demo:set"},
  "probeSet": {"inline": ["Can I enter at 4:30 pm on Saturday?"]},
  "models": ["demo-model"],
  "languages": ["en"],
  "affect": false,
  "requestedOutputs": ["denominators"]
}
```

이 예제의 역할은 전송 형식 검증이다. 실사용에서는 고객이 보낼 법한 질문 자체에 장소나 상황이 충분히 들어 있어야 한다. 애초 질문에 없던 목표 상호를 수집 직전에 덧붙이면 명시 트랙으로 구분한다. 상권 전체의 자연 탐색은 “사계에서 토요일 늦게도 입장 가능한 체험 장소가 있을까?”처럼 대상을 노출하지 않는 질문으로 시작한다.

**v1 호환 규칙.** `target.type`은 brand·product·poi·content_set·alley다. 참조 방식이면 `probeSet`을 `{"ref":"demo:frozen"}` 하나로 바꾼다. 인라인은 1~40개의 문자열이며 문항당 최소 3자다. 모델 1~6개, 언어 1~8개, 언어 문자열은 2~5자다. `correlationId`는 BSW의 고객·워크스페이스·매출·개인 ID를 읽을 수 없는 임의 키다. 인증 비밀값과 로그 참조를 분리한다.

**패널 확장 순서.** 먼저 원래 입력마다 승인한 슬롯을 확정한다. 실행 가능한 표면과 언어의 조합만 묶고, 같은 실행 조건 안에서 40개씩 나눈다. BSW에서 `(상관 ID, 배치, 입력 순번, 모델, 언어, 반복)`을 동결 슬롯에 매핑한다. 원문만으로 중복을 제거하면 같은 질문을 두 번 관측하려던 계획이 손실된다. 처리 도중 실패한 원래 배치를 동일 키로 재제출할 때에는 기존 접수 상태를 조회한다. 재시도는 해당 실행에 새 시도 번호를 추가한다.

### 4.3 BSW 내부의 관측 연결 레코드

아래 형식은 BSW `observationContractSchema`에서 유효하다. KPL v1 요청이나 응답과 별개인 BSW 내부 규격이다. 운영에서는 인증된 원천의 증표로 확인한 결과에 한해 이 레코드를 만든다.

```json
{
  "record_id": "demo-event",
  "contract_version": "1.0",
  "producer": "kplacelab",
  "correlation_id": "demo:b0",
  "scope_id": "demo-scope",
  "effective_at": "2026-12-14T00:00:00Z",
  "recorded_at": "2026-12-14T00:01:00Z",
  "payload": {
    "panel_revision": 1,
    "slot_id": "s1",
    "window_id": "w1",
    "locale": "en",
    "market": "JP",
    "surface_id": "demo-api",
    "track": "natural",
    "attempts": 2,
    "status": "answer",
    "search": "unknown",
    "evidence_ref": "demo-evidence"
  }
}
```

1. 1.0에는 panel_id·parcel_id가 없다. BSW가 인증된 작업공간·범위·상관 ID·슬롯으로 원래 요청을 찾는다. 패널과 원래 슬롯은 정확히 하나여야 하며, 그 슬롯이 여러 필지에 연결됐다면 승인된 사용처 관계를 따로 조회한다. 원래 계획과 다른 창·판본·언어·표면이면 격리한다.
2. 유효 상태는 `answer`, `answer_source_unavailable`, `no_ai`, `normal_decline`이며 증거 참조가 필요하다. `transport_failed`에는 실패 사유가 필요하다. `attempts`는 1 이상이므로 미시도 슬롯은 계획에만 남는다. `completed`와 `unmeasurable`은 이 열거형에 없다. 빈 결과를 임의의 정상 상태로 치환하지 않는다.
3. `track`은 natural·injected·search_off·multiturn이다. ‘브랜드 명시’와 ‘비브랜드 탐색’은 등록된 문항 유형으로 보존한다. 기존 1.0에 새 열거형을 억지로 끼워 넣지 않는다. 자연 발견 집계에는 사전에 그렇게 정의된 문항군만 포함한다.
4. `evidence_ref`를 해석해도 현재 v1이 제공하지 않는 사실은 알 수 없다. 별도 판독 계약의 신뢰할 수 있는 원천이 필요하다. 누락된 판독은 참·거짓과 구분해 보류한다. 제출자가 보낸 `targetCited=true`만으로 인용 건수를 올리지 않는다.

### 4.4 제안하는 최소 판독 증표와 권한

민간 서비스의 확장 계약을 승인하는 경우에 한해 아래 필드를 추가한다. 원래의 v1 `ProbeResult`와 BSW 1.0 payload는 엄격한 스키마를 계속 사용한다. 확장 전에는 대역에서만 대응 관계를 시험한다.

| 비공개 증표 묶음 | 최소 의미 | 목적 |
|---|---|---|
| 실행 | 서비스 내부 결과 참조, 동결 집합 지문, 문항 순번·문항 지문, 시도 번호, 실제 표면·방법 판본, 상태와 시각 | 원래 의뢰와 같은 조건인지 검증 |
| 채택 | 채택 시도 ID, 판독 판본, 교체한 종전 기록 참조와 사유 | 같은 슬롯에 하나의 현행 결과. 정정도 이력 재생 가능 |
| 검색·출처 | 검색 사용 yes/no/unknown, 도구 반환 목록 유무, 구조화 인용 존재, 허용된 출처 참조, 대상 URL 일치 여부 | 검색 후보·본문 URL·실제 인용의 혼동 방지 |
| 내용 | 자연 본문 언급, 개체 식별, 주장 지지 여부와 불명 사유, 실제 사실 일치·누락·오류, 광고 존재·광고만 여부 | 관측 수집 성공과 답변의 질을 별도로 판정 |
| 출처 통제 | 허용된 증거 참조, 확인일·효력 구간, 재확인 여부, 정정 참조 | BSW의 확인·보강 의뢰와 스튜디오의 공개 재조회로 연결 |

비공개 원문·연락처·판매자 주문·편집 예산·BSW 테넌트 식별자는 이 증표에서 제외한다. 원본 보관은 KPL의 권한 있는 저장소로 제한한다. BSW가 독립 판독을 검토할 때는 허용된 근거 참조와 최소 구간만 조회한다. 공공기관 계층을 이 서비스의 대상에 넣지 않는다.

## 5. 측정과 비교가 지켜야 할 조건

### 5.1 계획을 먼저 동결한다

BSW에서 통제하는 계획에는 필지와 문항 판본, 원문·조건 해시, 표면, 언어, 시장과 위치 전달 여부, 반복, 시점, 허용 모델, 검색 설정, 비용 상한과 재시도 규칙이 필요하다. 공급자가 실제 반환한 모델 이름과 요청 모델명이 다르면 별도의 변경 신호로 남긴다. 계절·모델·판독 규칙이 바뀐 결과는 그대로 이어 붙이지 않는다.

**관측창의 대사 원칙**은 모든 고유 계획 슬롯이 미시도, 진행 중, 종결 실패, 채택된 유효 결과 중 정확히 한 상태를 갖는 것이다. 실제 시도 횟수는 이 상태 합계와 별개다. 유효한 응답이라도 사실표가 낡아 판정할 수 없으면 ‘유효 수집·사실 판정 보류’다. 기술 오류가 고객의 과업 실패로 둔갑하는 일을 막는다.

### 5.2 같은 출력에 붙는 서로 다른 지표

| 구분 | 판정할 사실 | 결과를 읽는 법 |
|---|---|---|
| BSW T·N·S | 자연 계획, 유효 자연 응답, 검색 사용 확인 | N/T는 완료율이다. S/N에는 검색 여부 불명의 건수를 붙인다 |
| BSW M·C·Mc | 본문 자연 언급, 사전 등록 URL의 실제 인용, 제시 출처가 언급을 지지함 | M/N·C/N·Mc/M. 본문에 브랜드가 없어도 출처 인용은 가능하다 |
| BSW Q·H·U·A | 적격 언급, 중대 위해, 핵심 판독 불가, 광고 관측 | Q/N과 Q/M의 질문이 다르다. H·Q·U는 상호 배타적이고 경미 결함은 따로 둔다. 광고만 있으면 자연 M과 C는 0이다 |
| K-Brand Lab | M-01 계획 대비 수집, M-04 실질 답변 중 언급, M-05 전체 수집 중 언급, M-09 실질 답변 중 공식 인용, M-14 확인한 주장 중 출처 지지 | 기존 분모를 유지한다. 슬롯·실질 답변·검증한 주장은 다른 분석 단위다 |
| 공공 정밀 측정 | S1 도구 반환 목록에 등장, S2 공식 인용, S3 첫 근거의 공식성, S4 실제 내용 대조 | 공공 고유 문항·정본·판본·공표 규칙으로 계산한다. 상업 BSW의 S나 C와 같은 기호로 취급하지 않는다 |
| 정동 4값 | match·mismatch·unspecified·unmeasurable | 대상 정본, 언어와 판독 규칙이 유효할 때만 해석한다. 사실 일치와 별도다 |

여기서 BSW 지표는 직영 운영자의 비공개 검토용이다. 측정 서비스 외부 응답에는 승인된 항목만 전달한다. 분모가 0이면 비율은 `null`과 사유를 둔다. 분모가 양수인데 분자가 0인 경우만 0%가 가능하다. 도구 반환 목록이 보이지 않으면 검색 후보 노출을 추정하지 않는다. 인용 출처를 읽을 수 없어도 인용 사실과 유효 응답은 보존한다.

### 5.3 공동 인수 X-03·04의 손계산

아래는 이전 SDD의 합성 자료다. 실제 서비스의 성과값과 구분한다. ‘—’는 그 칸에서 추가로 세는 판독이 없다는 뜻이다.

| 슬롯 | 트랙 | 시도 | 종결 상태 | 검색 | 추가 판독 |
|---|---|---:|---|---|---|
| n1 | 자연 | 2 | answer | yes | M·C·Mc·Q |
| n2 | 자연 | 1 | answer | unknown | C |
| n3 | 자연 | 1 | no_ai | no | — |
| n4 | 자연 | 1 | normal_decline | unknown | — |
| n5 | 자연 | 1 | answer | unknown | A만 |
| n6 | 자연 | 1 | transport_failed | unknown | 수집 실패 |
| n7 | 자연 | 1 | answer_source_unavailable | yes | M·C·U |
| n8 | 자연 | 1 | answer | yes | M·H |
| d1 | 근거 주입 | 1 | answer | no | 진단용, 자연 합계에서 제외 |

자연 계획 T=8, 시도 9, N=7, 검색 확인 3·미사용 1·불명 3이다. M=3, C=3, Mc=1, Q=1, H=1, U=1, A=1이다. 원문 지지 여부를 모르는 n7을 오인용으로 확정하지 않는다. n2가 인용되더라도 언급이 늘지는 않는다. n6의 시도가 실패했어도 계획 8개가 7개로 바뀌지 않는다.

X-04는 전송 직전의 실제 요청 본문을 확인한다. 목표 브랜드·목표 URL·정답·비교군·주입 원문이 자연 질문의 외부 요청에 새로 들어간 건수는 0이다. 판독자 두 명은 서로의 판정과 제작자의 기대를 보지 않고 각각 근거 위치를 기록한다. 합의 전 두 라벨과 최종 결론, 합의 이유를 모두 남긴다.

### 5.4 필지 단위로 비교한다

같은 질문을 열 번 실행해도 고객 열 명이 질문했다는 뜻은 아니다. 한 질문은 10회 중 9회, 다른 질문은 1회 중 0회 인용됐다면 슬롯별 인용은 9/11, 두 질문을 같은 비중으로 본 결과는 45%다. 어떤 질문이 더 자주 반복됐는지 확인하고, 질문별 집계와 사전에 정한 가중 방식을 명시한다. 관측이 전혀 없는 질문 수와 해당 가중치도 함께 보고한다.

여러 문항이 한 필지에 속하면 필수 조건과 보조 조건을 구분한다. ‘16시 30분 입장’ 사례에서 폐장 시각만 정확해도 마지막 입장 조건이 틀리면 해당 과업은 미해결이다. 하나의 질문을 네 언어로 번역한 사실이 고유 필지 수나 실제 수요를 늘리지는 않는다. 불확실성은 질문군·원천·날짜의 의존을 고려해 보고한다.

## 6. AI 생리학 여섯 원리와 검증 실험

T6의 여섯 원리를 관측 시스템에서 검증할 수 있는 가설과 설계 원칙으로 사용한다. 핵심 정리 v0.1은 해당 연구 프로그램의 자체 실측과 독립 재현이 아직 없다고 명시한다. 다음 예시는 KPlaceLab의 운영 효과를 시험하는 방법이다.

| 원리 | KPlaceLab에서 물을 질문 | 검사와 변경 판단 |
|---|---|---|
| 정보 | 허용된 최소 증표만 봐도 원문 검토자와 같은 다음 행동을 고르는가 | 원문 검토와 요약 검토에서 정정·추가 수집·기존 답 보강·보류가 달라진 빈도와 방향을 기록한다. 바뀐 판단을 일으킨 조건만 보강한다 |
| 잔차 | 처리하지 않은 질문이 다음 회차까지 남는가 | 계획과 종결 상태를 대사한다. 미시도·미해석 참조·원문 접근 불가·판독 보류별 체류일과 담당자를 본다 |
| 구조 | 시장·언어·시점 중 어떤 차이가 결론을 바꾸는가 | 조건 하나만 바꾼 질문 쌍과 필요한 다요인 조합을 비교한다. 전개 후 미치환 토큰과 허수 지역 축을 검사한다 |
| 분포 | 쉬운 질문과 자주 관측한 질문이 결과를 지배하는가 | 고정·경계·회전 문항별 결과와 미선정 과업의 보류 평가를 대조한다. 같은 질문 반복과 독립 문의를 구분한다 |
| 보존 | 재전송·요약·번역 전후에도 숫자·단위·예외의 주체가 같은가 | 마지막 입장과 폐장, 서로 다른 업체의 배송국을 맞바꾸는 시험을 한다. 총합이 같아도 항목이 바뀌면 실패다 |
| 독립 | 생성자와 검토자가 같은 실수를 놓치는가 | 블라인드 판독과 독립 사실표를 사용한다. 둘이 공통으로 놓친 오류와 합의 전 불일치를 따로 집계한다 |

### 첫 현장 검증 세 가지

**시험 1 · 무유도 질문과 기존 안내형 요청.** 같은 질문군에서 수집 목적이 허용된 범위 안에 두 요청 구성을 동결한다. 문항과 실행 시점을 짝짓고 순서를 바꿔 실행한다. 한쪽은 원문만, 다른 쪽은 안내를 넣은 진단 조건으로 판독한다. 주요 결과는 자연 인용 차이와 사실 누락 차이다. 두 조건의 결과가 다르더라도 그 차이를 콘텐츠 개정의 효과로 해석하지 않는다.

**시험 2 · 필요한 근거의 최소량.** 사용 권한이 있는 검토자가 전체 자료와 제한된 증표를 가린 채 독립적으로 본다. 선택지와 정답 기준을 먼저 고정한다. ‘조사 필요’를 ‘페이지 신규 제작’으로 바꾼 비율, 중대한 정정 누락과 대조 시간을 함께 기록한다. 빠져서는 안 되는 값이 소실되면 해당 종류의 자동 인계를 보류한다.

**시험 3 · 공개판 변경과 고객 과업 해결.** 원천과 문항이 겹치지 않는 비교 필지를 마련하고 각 필지의 이전 추세, 같은 기간의 다른 편집, 모델 변경, 재색인 지연을 확인한다. 주요 결과는 필수 조건을 빠짐없이 맞힌 독립 과업의 변화다. 부차적으로 자연 인용·원천 확인 시간·유효 관측당 비용을 본다. 비교칸의 분모가 없거나 실제로 같은 원천을 공유하면 기술적 전후 추이만 보존한다.

모든 시험에 사전 등록 ID·동결 시각·가설·반증 조건·제외 규칙·중단 조건·비용 상한·대상 판본을 기록한다. 표본 크기는 인용률이나 공백률의 예상 범위와 구별하고 싶은 차이, 반복 간 상관을 보고 결정한다. 공개 공공 트랙은 해당 사전 등록과 승인 절차를 유지한다. 예컨대 `lib/jeongdap/agreement.ts`의 범용 검사 문턱과 `docs/EVIDENCE.md` C-12의 H3 자동·사람 판독 기준이 달라 적용 대상을 확인해야 한다. 같은 범주만 나와 일치도 보정이 불가능하면 원래 단순 일치와 사례 수를 남겨 다시 표집한다.

## 7. 직영 허브에서의 활용

### 사계·제주와 회원 AI홈피

상권 공통 탐색은 같은 조건의 질문 한 번으로 여러 점포의 등장과 출처를 판독할 수 있다. 먼저 “사계에서 늦게 입장할 수 있는 체험은?” 같은 질문을 사용한다. 그 뒤 조건을 확인해야 하는 체험처에 한해 지명 질문을 별도 실행한다. 점포마다 같은 대화 출력을 다시 구매하는 비용을 줄이면서, 사실 오류가 큰 지점에 추가 관측을 집중하는 방식이다. 공통 응답 ID와 점포별 판독 ID를 구분한다.

운영 시간표가 정정되면 지면마다 새 값의 실제 공개 재조회가 있는지 확인한다. 제주 광역 안내만 구판이라면 그 지면의 재게시 또는 재조회가 다음 동작이다. 관측 재시도는 공개가 확인된 조건에 한정한다. 같은 자료를 쓴 회원 AI홈피와 제주 허브는 서로 독립적인 비교군이 아니다.

### 글로벌 K-Food의 첫 지도

브랜드가 없는 분야에도 ‘기존 최선 답이 어떤 조건을 놓쳤는가’라는 가치 있는 질문이 있다. 첫날에는 BSW가 실문의·공개 자료·미분류 사례로 조건을 찾는다. KPL의 현재 민간 프로브는 허용된 대상이 필요하다. 실제 자료 세트가 등록되면 인용 여부와 필수 조건 누락을 같은 질문에서 반복 관측한다.

**후속 제안은 비브랜드 주제의 독립 관측이다.** 사전에 고정한 질문과 판정 규칙으로 AI가 실제로 내놓는 출처, 상충하는 사실, 누락된 결정 조건을 기록한다. 출처가 희소한 조건과 이미 충분한 조건을 함께 확인한다. 판정할 정본이 없으면 탐색 결과에 ‘미확인’을 붙인다. 이 단계에서 실수요 크기는 BSW의 독립 원천으로 판단하고, KPL은 어디까지 관측했는지 증표를 제공한다. 기존 v1 대상 유형을 바꾸려면 별도 FR·ADR과 규격 판본을 확정한다.

### 편집회의에서 한 필지를 닫는 규칙

| 받은 증거 | 다음 책임자 | 완료 증거 |
|---|---|---|
| 패널 미해결·빈 응답·모델 판본 변경 | KPL 측정 담당 | 같은 조건으로 다시 관측했거나 비교 중단 사유가 기록됨 |
| 원천 미조사·책임자 미상 | BSW 조사자 | 확인할 원문·담당자·다음 확인일이 등록됨 |
| 공식 원문에 조건 누락 | 회원 AI홈피 담당자 | 사실 확인과 해당 판본·이용 허가 |
| 일부 지면이 구판 | 스튜디오 편집장 | 영향받은 목적지의 공개 재조회 증표 |
| 원문 충분·답변 오해 반복 | 측정 담당과 편집장 | 독립 판독에서 누락 조건 확인, 표현 변경 실험 또는 보류 결정 |
| 기존 공개 원문으로 과업 해결 | BSW 필지 책임자 | 원문 연결과 재검토일. 중복 제작 비용을 쓰지 않음 |

## 8. 근거와 판본

- [AI 생리학 통합 이론 T6](https://chatgpt.com/library?file_id=libfile_fde3_f-39715057ed188191950135f8246a03a1_ff81bf43225c8191bdb7a4d291fdd3af&account_id=personal) 제5·8·11·14·17·19장, 제24장 표 24.3~24.4, PDF 311~312쪽. 인계 충분성, 공동 누락, 보정과 사전 등록을 적용했다.
- [통합 이론서 핵심 이론 정리 v0.1](https://chatgpt.com/library?file_id=libfile_fde3_f-dc799c389aa48191bbc299ce94a13509_ff81bf43225c8191bdb7a4d291fdd3af&account_id=personal) 1~6쪽. 근거 수준과 여섯 원리의 적용 범위를 참조했다.
- [질문 필지 방법론과 선점 전략 v1.1](https://chatgpt.com/library?file_id=libfile_fde3_f-e6911fcca2048191ac98b13aa7f41f3e_ff81bf43225c8191bdb7a4d291fdd3af&account_id=personal) §3~4, §9~14, §28.1. 질문의 경계, 정본, 측정 문항과 제작 문구 분리를 참조했다.
- [AEO·GEO 레퍼런스 v3.1](https://chatgpt.com/library?file_id=libfile_fde3_f-413962fcafd48191b584860e0696ce56_ff81bf43225c8191bdb7a4d291fdd3af&account_id=personal) 10~13장, 15~21쪽. 표면, 유효 분모, 반복 및 비교의 단위를 참조했다.
- [앞선 BSW 작업 지시서](https://chatgpt.com/library?file_id=libfile_fde3_f-996636094ba881919614b89168759d41_ff81bf43225c8191bdb7a4d291fdd3af&account_id=personal)와 [공동 계약 SDD](https://chatgpt.com/library?file_id=libfile_fde3_f-35b19b22b92081918d55bd956ffa97c4_ff81bf43225c8191bdb7a4d291fdd3af&account_id=personal)의 X-03·04를 사용했다. 현재 BSW에 이미 추가된 코드와의 차이는 작업 지시서에 기록했다.
- KPlaceLab 로컬 기준은 `AGENTS.md`, `docs/PRD.md`, `docs/adr/`, `docs/gap-service/spec/`, `docs/measurement-spec/spec/02_질문필지_규격.md`, `docs/EVIDENCE.md`다. 봉인 산식은 이 문서의 대상에서 제외한다.

## 부록 · 두 저장소의 함수로 계약과 반례를 재현하는 방법

두 프로젝트에 의존성이 설치된 상태에서 아래 코드를 임시 `kpl_contract_replay.cjs`에 저장한다. KPlaceLab 루트에서 `node <임시 파일의 전체 경로>`를 실행한다. BSW가 형제 폴더에 없으면 첫 번째 인자로 해당 레포 루트를 지정한다. 로컬 TypeScript와 각 레포의 Zod를 사용한다. DB·인증·모델·전송은 대역이며, 운영 키나 원격 주소가 필요하지 않다.

출력 순서는 2절의 재현표와 대응한다. `emptyPlan`, `otherTrack`, `firstAdopted`, `failedOnce`의 숫자는 T·N·C·미시도 목록 길이다. `delivery`는 수신 순번·원장 처리·시도 집계·필지 인용 건수다. 대조 요청의 `controlAccepted=true`는 문법 검사 통과만 뜻한다. 이 스크립트는 변경 전 동작을 관찰한다. 새 코드의 합격 조건은 작업 지시서의 각 인수 ID를 따른다.

<details>
<summary>계약·재전송·수집·사실 판독 재현 코드 펼치기</summary>

```javascript
// KPlaceLab 루트에서 node <이 파일>.cjs 실행. BSW가 다른 폴더라면 첫 인자로 경로를 지정한다.
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const crypto = require('node:crypto');
const kpl = process.cwd();
const bsw = path.resolve(process.argv[2] || path.join(kpl, '..', 'bsw'));
const ts = require(path.join(kpl, 'node_modules/typescript'));

function readModule(root, file, mocks = {}) {
  const code = fs.readFileSync(path.join(root, file), 'utf8');
  const compiled = ts.transpileModule(code, {
    compilerOptions: {
      target: ts.ScriptTarget.ES2020,
      module: ts.ModuleKind.CommonJS,
      esModuleInterop: true
    }
  });
  const output = {};
  const context = {
    exports: output,
    process: { cwd: () => root, env: {} },
    URL, console, setTimeout: callback => callback(),
    require(name) {
      if (Object.hasOwn(mocks, name)) return mocks[name];
      if (name === 'crypto') return crypto;
      if (name === 'path') return path;
      if (name === 'zod') return require(path.join(root, 'node_modules/zod'));
      throw new Error('Unexpected dependency ' + name);
    }
  };
  vm.runInNewContext(compiled.outputText, context, { filename: file, timeout: 3000 });
  return output;
}

const adapterMocks = {
  '../../supabase': {},
  '../../api-auth': { validateSafePublicUrl: url => url },
  '../feature-flags': {},
  '../permissions': {}
};
const { KPlaceLabAdapter: adapter } =
  readModule(bsw, 'lib/atlas/adapters/kplacelab-adapter.ts', adapterMocks);
const contracts = readModule(bsw, 'lib/atlas/contracts/schemas.ts');
const affect = readModule(kpl, 'lib/affect-tier/index.ts', {
  fs: { readFileSync: fs.readFileSync }
});
const service = readModule(kpl, 'lib/gap-service/index.ts', {
  '@/lib/affect-tier': affect,
  '@/lib/supabase/server': {
    createAdminClient: () => ({
      from: () => ({ insert: async () => ({ error: { message: 'test-only refusal' } }) })
    })
  }
});

async function compareWire() {
  const received = [];
  const slots = Array.from({ length: 41 }, (_, i) => ({
    panel: 'panel-demo', question: 'What is the closing time for session ' + i + '?',
    language: 'en', track: 'natural', target_url: 'withheld', rubric: 'withheld'
  }));
  const dispatch = await adapter.dispatchNaturalBatchToKPlaceLab({
    endpointUrl: 'https://example.invalid/offline',
    correlationId: 'demo', slots,
    fetchImpl: async (_, options) => {
      const body = JSON.parse(options.body);
      received.push(body);
      const ok = service.ProbeRequestSchema.safeParse(body).success;
      return { ok, status: ok ? 201 : 422 };
    }
  });
  console.log('dispatch', dispatch.status, received.length);
  for (const body of received) {
    const parsed = service.ProbeRequestSchema.safeParse(body);
    const failed = parsed.success ? [] : parsed.error.issues.map(issue => issue.path[0]);
    const translated = {
      correlationId: body.correlationId,
      target: { type: 'content_set', ref: 'demo:set' },
      probeSet: { inline: body.probeSet.map(entry => entry.question) },
      models: ['demo-model'], languages: ['en'], affect: false,
      requestedOutputs: ['denominators']
    };
    console.log('wire', body.probeSet.length, failed.join(','),
      'controlAccepted', service.ProbeRequestSchema.safeParse(translated).success);
  }
  const refRequest = {
    correlationId: 'ref-test', target: { type: 'content_set', ref: 'demo:set' },
    probeSet: { ref: 'demo:frozen' }, models: ['demo-model'],
    languages: ['en'], affect: false
  };
  const first = await service.executeServiceProbe(refRequest, 'offline');
  const second = await service.executeServiceProbe(refRequest, 'offline');
  console.log('service', first.status, first.bands?.overall, first.denominators?.queries,
    'verdictCount', first.verdicts?.length, 'sameId', first.probeId === second.probeId);
  const fixtureFile = 'docs/gap-service/spec/fixtures/ProbeRequest.json';
  const fixture = JSON.parse(fs.readFileSync(path.join(kpl, fixtureFile), 'utf8'));
  const omitted = { ...fixture };
  delete omitted.requestedOutputs;
  const variations = [fixture, omitted,
    { ...fixture, target: { type: 'brand', ref: 'lg-1234' } },
    { ...fixture, models: [''] }, { ...fixture, languages: ['zh-Hans'] }
  ];
  console.log('zodCases', variations.map(row => service.ProbeRequestSchema.safeParse(row).success));
}

function testObservation() {
  const event = {
    record_id: 'demo-event', contract_version: '1.0', producer: 'kplacelab',
    correlation_id: 'demo:b0', scope_id: 'demo-scope',
    effective_at: '2026-12-14T00:00:00Z', recorded_at: '2026-12-14T00:01:00Z',
    payload: {
      panel_revision: 1, slot_id: 's1', window_id: 'w1',
      locale: 'en', market: 'JP', surface_id: 'demo-api', track: 'natural',
      attempts: 2, status: 'answer', search: 'unknown', evidence_ref: 'demo-evidence'
    }
  };
  const accepts = record => contracts.observationContractSchema.safeParse(record).success;
  const extra = { ...event, payload: { ...event.payload, targetCited: true } };
  console.log('acceptedObservation', accepts(event), 'extraFlag', accepts(extra));
  const candidate = {
    slotId: 's1', track: 'natural', terminal: 'answer',
    search: 'unknown', evidenceRef: 'demo-evidence', targetCited: true
  };
  const plan = {
    slotId: 's1', questionKey: 'q1', market: 'JP',
    locale: 'en', surfaceId: 'demo-api', track: 'natural'
  };
  function show(label, plans, events) {
    const result = adapter.reconcileObservations(plans, events);
    console.log(label, result.T, result.N, result.C, result.preservedUnattemptedSlots.length);
  }
  show('emptyPlan', [], [candidate]);
  show('otherTrack', [{ ...plan, track: 'injected' }], [candidate]);
  show('firstAdopted', [plan], [
    { ...candidate, adopted: true }, { ...candidate, adopted: false, targetCited: false }
  ]);
  show('failedOnce', [plan], [{ ...candidate, terminal: 'transport_failed' }]);
  return event;
}

async function testReplay(event) {
  // DB 역할만 대체한다. 원장 중복 판정과 필지 카운터 변경은 BSW의 실제 함수를 호출한다.
  const { ContractLedgerService: ledger } = readModule(
    bsw, 'lib/atlas/contracts/contract-ledger-service.ts',
    { ...adapterMocks, './schemas': contracts }
  );
  const memory = ledger.createMemoryLedger();
  const receipt = {
    ingestToLedger: async (_, type, record) => ledger.acceptInMemory(memory, type, record)
  };
  const plan = [{
    slot_id: 's1', question_key: 'q1', market: 'JP', locale: 'en',
    surface_id: 'demo-api', track: 'natural'
  }];
  let count = 0;
  const database = {
    from(table) {
      if (table !== 'atlas_planned_slots' && table !== 'atlas_parcels') throw Error(table);
      return {
        data: table === 'atlas_planned_slots' ? plan : [],
        select() { return this; },
        eq() { return this; },
        maybeSingle() { return { data: { natural_citation_count: count } }; },
        update(row) { count = row.natural_citation_count; return this; }
      };
    }
  };
  const { ContractPipelineService } = readModule(
    bsw, 'lib/atlas/contracts/contract-pipeline-service.ts', {
      '../../supabase': { getSupabaseAdminClient: () => database },
      '../../events/editorial-handoff-service': {},
      '../../preflight/feature-flags': {},
      '../adapters/kplacelab-adapter': { KPlaceLabAdapter: adapter },
      './contract-ledger-service': { ContractLedgerService: receipt },
      './publication-reconciler': {},
      './settlement-reconciler': {}
    }
  );
  for (let delivery = 1; delivery <= 2; delivery++) {
    const output = await ContractPipelineService.ingestAndReconcile(
      'demo', 'observation', event, { parcelId: 'demo-parcel', targetCited: true }
    );
    console.log('delivery', delivery, output.status, output.observationSummary.attempts, count);
  }
}

async function testCollector() {
  const web = readModule(kpl, 'lib/measurement/collector-websearch.ts');
  const profile = {
    run_profile_id: 'demo', model_identifier: 'test', language: 'en', preamble: 'demo',
    parameters: {
      reasoning_effort: 'low', max_output_tokens: 100, search_context_size: 'low',
      user_location: { type: 'approximate', country: 'KR' },
      tool_choice: 'auto', include_sources: true
    },
    max_retries: 1
  };
  let requests = 0;
  const client = { responses: { create: async () => {
    requests++;
    if (requests === 1) throw Object.assign(new Error('retry'), { status: 429 });
    return { model: 'test', output: [] };
  } } };
  const response = await web.collectWebSearchOnce(client, profile, {
    questionId: 'q1', agencyHandle: 'demo', text: 'What is open?', attempt: 1
  });
  const guard = new web.RunGuard({
    maxCalls: 2, maxSearchCalls: 5, maxErrorRate: 0.1, minSampleForErrorRate: 10
  });
  const verdict = guard.observe(response);
  console.log('collector', requests, response.outcome, 'empty', response.raw_text === '',
    'guardCalls', guard.snapshot().calls, 'haltAfterTwo', verdict.halt);
}

function testJudgments() {
  const { verifyObservation } = readModule(kpl, 'lib/measurement/verifier.ts');
  const question = { id: 'q1', type: 'value', difficulty: 'D1' };
  for (const text of ['10명', '110명', '10명이 아닙니다']) {
    const result = verifyObservation({
      question,
      observation: {
        observation_id: 'sample', agency_handle: 'demo',
        extracted: { stated_value: text, public_source_present: true }
      },
      groundTruth: { questionId: 'q1', ledgerValue: '10명', ledgerAsOf: '2026-12-14' }
    });
    console.log('ledger', text, result.result);
  }
  const { buildGrid } = readModule(kpl, 'lib/measurement/grid-analyzer.ts');
  const grid = buildGrid({
    agencyHandle: 'demo', windowStart: '2026-12-01', windowEnd: '2026-12-14',
    questions: [{ id: 'q1', source_basis: 'fixture', owner_role: 'none' }]
  });
  console.log('noCells', grid.rows[0].row_verdict, grid.rows[0].ownership?.owner_role);
  const { MetricsCalculator } = readModule(kpl, 'lib/kbrandlab/analysis/metrics.ts');
  const row = { slotId: 's1', captureStatus: 'captured' };
  console.log('duplicateSlot', MetricsCalculator.calcM01([row, row], 1).display);
  const constants = readModule(kpl, 'lib/jeongdap/constants.ts');
  const stability = readModule(kpl, 'lib/jeongdap/stability.ts', { './constants': constants });
  const one = { s3FirstCitationOfficial: true, s4Label: 'match' };
  console.log('oneOfNine', stability.evaluateNineRunStability([one]).isStable);
  const agreement = readModule(kpl, 'lib/jeongdap/agreement.ts');
  const singleClass = agreement.computeInterRaterAgreement([
    { itemId: 'one', raterA: 'same', raterB: 'same' }
  ]);
  console.log('constantLabels', singleClass.cohensKappa, singleClass.passesValidityGate);
  const { estimateMapsEffect } = readModule(kpl, 'lib/maps/core/effect.ts');
  const estimate = estimateMapsEffect({
    treated: { preNumerator: 0, preDenominator: 0, postNumerator: 6, postDenominator: 10 },
    control: { preNumerator: 3, preDenominator: 10, postNumerator: 3, postDenominator: 10 }
  });
  console.log('noBaseline', estimate.status, estimate.effectClaimAllowed);
}

async function run() {
  await compareWire();
  const record = testObservation();
  await testReplay(record);
  await testCollector();
  testJudgments();
}
run().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
```

</details>
