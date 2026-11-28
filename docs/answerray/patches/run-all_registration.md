# 추가안 · `tests/invariants/run-all.ts`

AWP01 에서 테스트 파일을 만들 때 두 줄을 더한다. 기존 줄은 바꾸지 않는다.

```ts
import { testAnswerRaySignals } from './answerray-signals.test';
```

```ts
    { name: 'ADR-0034~0036: AnswerRay 페이지 신호(ARAY-INV-01~09) · 3값 진단 · 처방 실행물 검증', fn: testAnswerRaySignals },
```

테스트 파일은 저장소의 다른 불변식 테스트와 같은 모양을 따른다. `assert` 도우미를 파일 안에 두고, 실패하면 `Error` 를 던지며, 네트워크를 쓰지 않는다. 작업 묶음이 진행되면서 같은 함수 안에 검사를 늘린다 (spec/07 "신규 불변식 테스트").
