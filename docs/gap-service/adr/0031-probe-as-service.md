# ADR-0031 · 정동·사실 프로브를 외부 서비스로 열되, 요청자(테넌트)를 저장하지 않는다

- 상태: 제안 (2026-11-07) · 관련: ADR-0025·0028·0029·0030, `AGENTS.md` INV-1~7, SaaS 기획 v1.0

## 결정
1. `POST /probes`는 대상(브랜드·상품·POI·콘텍츠 세트 참조)·질의 셋·모델·언어만 받는다. 요청자 식별자는 **요청 로그(`svc_requests`, 30일 보존)**에만 있고 `kb_*`/`kbl_local_*`/`probe_*` 테이블에는 쓰지 않는다.
2. 결과는 `affect_verdict`(4값: match·mismatch·unspecified·unmeasurable)·밴드·분모(질의 수·모델·언어·`method_version`·`axisSchemaVersion`)만. 점수·순위 없음.
3. 공공기관 층(`units`·`probe_*`)은 서비스 대상이 아니다(`target_type` enum에서 `public_unit` 제외 유지).
## 결과
aem-pdl이 0칸·6칸을 위임할 수 있다. 방화벽은 그대로. 비용은 요청 로그 보존 정책.
