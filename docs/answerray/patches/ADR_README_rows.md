# 추가안 · `docs/adr/README.md` 표

ADR-0034 ~ 0036 이 채택되면 `docs/answerray/adr/` 의 세 파일을 `docs/adr/` 로 옮기거나(권장) 링크만 걸고, 표 끝에 아래 세 행을 더한다. `docs/affect-tier`(0028 ~ 0030)와 `docs/gap-service`(0031 ~ 0033)의 ADR 도 2026-11-28 기준 이 표에 없다.

```markdown
| [0034](../answerray/adr/0034-answerray-as-maps-page-signal-layer.md) | AnswerRay 를 독립 제품이 아니라 MAPS 의 페이지 신호 계층으로 들인다 (합산 값·공개 스캔 주소·리드 승격 없음) | 제안 |
| [0035](../answerray/adr/0035-page-signal-collection-scope.md) | 페이지 신호는 승인된 테넌트의 도메인에서만 기존 수집 규칙으로 모으고 추가 전용으로 쌓는다 (헤드리스 미사용) | 제안 |
| [0036](../answerray/adr/0036-cause-signal-tristate-observed-first.md) | 원인 진단의 입력을 3값으로 바꾸고 선언보다 관측을 앞세운다 | 제안 |
```

번호 주의: 0018 · 0019 는 `AGENTS.md` 에서 인용되지만 `docs/adr/` 에 파일이 없고, 0020 도 비어 있다. 이 세트의 번호(0034 ~)는 2026-11-28 에 문서 전체에서 쓰인 가장 큰 번호(0033) 다음이다.
