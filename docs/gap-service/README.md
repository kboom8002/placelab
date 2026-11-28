# kplacelab gap-service — 격차·사전 등록·공표 서비스 층

한 줄: AEM-PDL 플랫폼(aem-pdl)이 상품의 0칸(격차)·4칸(봉인)·6칸(전후)·7칸(해소·정정)을 kplacelab에 위임할 수 있도록 API를 연다. kplacelab은 **무엇을 측정했는지는 알지만 누구(테넌트)의 상품인지는 저장하지 않는다**.

```
aem-pdl ──POST /probes(대상·질의 셋·모델·언어)──▶ kplacelab(kb_*/kbl_local_* 층) ──webhook probe.completed(affect_verdict)──▶ aem-pdl
aem-pdl ──POST /prereg(PAP·hash)──▶ prereg 레지스트리 ──webhook resolution.recorded──▶ aem-pdl
aem-pdl ──POST /prepost(발행 시점)──▶ 재프로브 스케줄 ──시계열──▶ aem-pdl
브랜드 ──정정 요청──▶ kplacelab 편집 ──처리 상태──▶ aem-pdl(상품 레코드에 연결만)
```
디렉터리: `adr/` `spec/` `spec/schema` `spec/fixtures` `spec/tools` `db/` `workpacks/` `prompts/` `traceability/` `reference/`. 모든 작업팩 `planned`.
