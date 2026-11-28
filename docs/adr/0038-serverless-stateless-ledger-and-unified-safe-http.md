# ADR-0038 · 서버리스 무상태 원장(레이트리밋·웹훅) 및 단일 안전 수집 코어(`lib/shared/safe-http`) 통합

- **상태**: 채택
- **일자**: 2026-11-28
- **관련 문서**: `AGENTS.md` INV-5 · INV-6, [`ADR-0013`](./0013-minimize-managed-services.md), [`ADR-0035`](./0035-page-signal-collection-scope.md), `docs/PRD.md` FR-115 · FR-116

## 맥락
코드베이스 감사에서 두 가지 구조적 결함이 확인되었다.
1. Vercel 서버리스 환경에서 로컬 파일시스템(`process.cwd()/docs/...`)에 쓰기를 시도해 `EROFS` 크래시가 발생하고, 레이트리밋·호스트 스로틀·결제 웹훅 멱등성 검사가 프로세스 인메모리 `Map`에 의존해 콜드 스타트와 다중 인스턴스 환경에서 초기화되었다.
2. 외부 페이지 수집기가 4곳(`lib/maps/signals/`, `cited-page-fetcher.ts`, `crawl-unit.ts`, `scan-worker`)에 중복 구현되어 일부 구현체가 하위 경로 `Disallow`를 무시하거나 `robots.txt` 실패 시 본문 요청을 강행하고 사설 IP 검증을 누락했다 (`INV-5` 위반 위험).

## 결정
1. **외부 매니지드 캐시 추가 없이 Postgres 원자적 원장 사용 (`ADR-0013` 정합).**
   - `api_rate_limit_buckets` + `consume_rate_limit` RPC로 슬라이딩/윈도우 쿼터를 원자적으로 집행하고, `maps_webhook_events` PK 제약으로 웹훅 재전송 멱등성을 보장한다.
   - 클라이언트 IP 추출은 스푸핑 가능한 좌측 `x-forwarded-for` 대신 플랫폼 주입 헤더(`x-vercel-forwarded-for` 우측 신뢰 값) 해시만 사용한다.
   - 모든 산출물·측정 아티팩트 저장은 로컬 디스크 대신 DB/Storage만 사용한다.
2. **단일 안전 수집 코어(`lib/shared/safe-http`) 통합 (`INV-5`).**
   - RFC 9309 `robots.txt` 파서, 사설·루프백·메타데이터 IP 및 DNS Rebinding 차단(`address-guard`), 리다이렉트 홉별 재검증, 단일 `SCANNER_UA`(`JeongdapNoteBot/1.0`), 호스트 최소 간격 보장을 `lib/shared/safe-http` 하나로 모아 모든 수집기가 의무적으로 경유하게 한다.
   - `robots.txt`가 거부하거나 판정 불가(`undetermined`)일 때는 어떤 수집기도 본문 HTTP 요청을 보내지 않는다.

## 근거
- Redis 등 별도 인프라 의존을 늘리지 않고도(`ADR-0013`) 기존 Supabase Postgres만으로 서버리스 정합성을 확보할 수 있다.
- 수집 규율(`INV-5`)은 가장 엄격하게 검증된 단일 구현체를 전 트랙이 공유해야 회귀 버그가 생기지 않는다.

## 결과
- 서버리스 `EROFS` 오류와 레이트리밋 우회가 제거되고, 전 수집기가 동일한 RFC 9309 및 SSRF 방어 계약을 따르게 된다.
