// lib/maps/signals/copy.ts
// 화면 문구 SSOT 로더 — 코드에 문장을 직접 적지 않고 spec/copy/ui_copy.ko.json 에서만 읽는다 (AGENTS_addendum.md)
// 출처: docs/answerray/spec/copy/ui_copy.ko.json

import rawUiCopy from '@/docs/answerray/spec/copy/ui_copy.ko.json';

export type AnswerRayCopyKey = keyof typeof rawUiCopy;

export const ANSWERRAY_UI_COPY: Readonly<Record<AnswerRayCopyKey, string>> =
  Object.freeze({ ...rawUiCopy });

export function getAnswerRayCopy(
  key: AnswerRayCopyKey,
  params?: Readonly<Record<string, string>>
): string {
  let text = ANSWERRAY_UI_COPY[key];
  if (params) {
    for (const [k, v] of Object.entries(params)) {
      text = text.split(`{${k}}`).join(v);
    }
  }
  return text;
}
