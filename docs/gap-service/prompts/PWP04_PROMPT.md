# PWP04 작업 지시 · 프로브 API·요청 로그·방화벽(ADR-0031)

`kplacelab` 저장소에서 `docs/gap-service/`와 `docs/affect-tier/`를 읽고 계획을 제시한 뒤 승인을 기다린다. 구속: `AGENTS.md` INV-1~7, `docs/measurement-spec/README.md` §0, ADR-0025·0028~0033.
범위: `POST/GET /v1/probes`, `svc_requests`(30일), affect-tier 프로브 셋 호출, 결과 조립(4값·밴드·분모), 웹훅 `probe.completed`, `target_type` enum 유지.
게이트: G-P4. `python3 docs/gap-service/spec/tools/validate_gap.py` 0 오류, 저장소 `tools/validate.py` 금지 정책, Semgrep(`spec/semgrep/gap-firewall.yml`) 통과를 증거로.
금지: 요청자(테넌트) 식별자를 kb_*/kbl_local_*/probe_*/prereg_*에 쓰기, 점수·순위·등급·총점, 인과 단정 문장, 공공기관 층 노출, 편집 결정의 API 변경, 가상 프로브 결과.
보고: 변경 파일, 테스트, 게이트, 미확인 사항 한 단락.
