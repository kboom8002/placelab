# ADR-0030 · 사전 등록 레지스트리를 AEM-Vibe OS 실험과 공유한다

- **상태**: 채택
- **일자**: 2026-11-28 (제안 2026-11-06)
- **관련 문서**: [`ADR-0009`](./0009-preregistration.md), `docs/PRD.md` FR-123, `docs/EVIDENCE.md` C-15·C-16

## 맥락
정답노트뿐 아니라 K-Brand Lab, 로컬레이다, AEM-Vibe OS 실험 전반에서 결과를 보기 전에 가설·반증 조건·중단 규칙을 동결해야 사후 합리화를 막을 수 있다. 레지스트리를 저장소마다 쪼개면 공개 규율과 불변성 검증이 파편화된다.

## 결정
1. `preregistrations` 테이블을 공유 사전 등록 레지스트리로 확장한다.
2. 확장 열로 `hypothesis_id`, `owner_system`(`jeongdap`·`kbrandlab`·`localradar`·`aem-b2l`·`aem-vbti`·`aem-vf`·`aem-core`), `axis_schema_version`, `pap_uri`, `pap_hash`, `frozen_at`, `status`(`draft`·`frozen`·`collecting`·`reported`), `report_uri`, `supersedes`를 둔다.
3. `frozen_at`이 기록된 행은 가설(`hypothesis`), 판정 기준(`criteria`), 반증 조건(`falsification`), `pap_hash` 변경을 DB 트리거로 거부하며 개정은 오직 새 행(`supersedes`)으로만 남긴다 (`INV-11`).
4. 사람 원문·개인 식별 데이터는 레지스트리에 저장하지 않는다.

## 근거
- 단일 동결 트리거와 공개 열람 표면으로 모든 트랙의 사전 등록 규율을 통일할 수 있다.

## 결과
- 공개 `/prereg` 페이지 및 API에서 `owner_system` 구분 조회가 가능해지며 `EVIDENCE.md` C-15·C-16과 직접 연결된다.
