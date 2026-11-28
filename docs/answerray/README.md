# kplacelab answerray — MAPS 원인 진단에 페이지 신호를 붙인다

한 줄: AnswerRay™ Cloud 기획(PRD·K-Pack v1.0, 개정안 v1.1)에서 **렌즈 1**(자바스크립트 없이 받는 원본 점검)과 **숫자 무창작 규칙**만 가져와, MAPS 스튜디오의 원인 6단계 진단이 손으로 적은 값 대신 **수집한 신호**로 돌게 한다. 독립 제품, 총점, 공개 스캔 주소, 헤드리스 렌더, 영업 리드 승격은 들이지 않는다.

```
승인된 테넌트의 등록 도메인
   └─ 렌즈 1 (SCANNER_UA · robots 준수 · 본문 미저장)
        └─ maps_page_signals (추가 전용) + maps_page_signal_facts (정본 값이 글자로 있는가)
             └─ 원인 신호 3값(yes · no · unknown) → diagnoseCause6Stage (관측 우선, ADR-0036)
                  └─ 간극 작업 (진단 근거 표시) → P2 · P4 실행물 (확인된 정본 값만)
                       └─ maps_interventions (실행물 해시) → 재수집으로 배포 확인 → Proof (대조군)
```

- 작성 2026-11-28 · 구현 0 · 모든 작업 묶음 `planned` · 사람 검토 전 초안
- 디렉터리: `adr/` `spec/` `spec/schema` `spec/fixtures` `spec/copy` `spec/policy` `spec/tools` `spec/semgrep` `db/` `patches/` `workpacks/` `prompts/` `traceability/` `reference/`
- 기존 문서·코드를 덮어쓰지 않는다. `docs/PRD.md` · `docs/EVIDENCE.md` · `docs/adr/README.md` 에 넣을 내용은 `patches/` 에 추가안으로만 둔다.
- 검증: `python3 docs/answerray/spec/tools/validate_answerray.py` (오류 0 이어야 한다)

처음 읽는다면 [`00_START_HERE.md`](00_START_HERE.md) 부터.
