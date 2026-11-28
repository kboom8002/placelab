# AGENTS 부록 · gap-service

affect-tier 부록 위에 추가:
1. 요청자(테넌트) 식별자는 `svc_requests`(30일)에만. 도메인 테이블·호출 인자에 넘기면 거부(Semgrep `gap-tenant-into-domain`).
2. aem-pdl 상품 id는 저장하지 않고 `correlationId`로만 돌려준다.
3. 전후 측정 문장에 인과 단정 금지어("때문에·효과로·덕분에") — 린트.
4. 정정 처리 결정은 편집만. API는 상태 노출만.
5. 공공기관 층(`units`·`probe_*`)은 어떤 서비스 엔드포인트에도 노출하지 않는다.
