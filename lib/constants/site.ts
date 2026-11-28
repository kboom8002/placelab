// lib/constants/site.ts
// 사이트 대표 URL 및 1차 사전 등록 공표 시점 게이트 정본 상수 (AGENTS.md §7, INV-17)

export const PUBLIC_SITE_URL = (
  process.env.SITE_URL ||
  process.env.NEXT_PUBLIC_SITE_URL ||
  'https://placelab-navy.vercel.app'
).replace(/\/+$/, '');

export const NAMED_UNIT_PUBLICATION_OPEN_AT = '2027-03-01T00:00:00+09:00' as const;

/**
 * INV-17: 1차 사전 등록 공표 약속에 따라 2027-03 이전에는 이름 붙은 단위 수치를 공개하지 않는다.
 */
export function isNamedUnitPublicationOpen(now: Date = new Date()): boolean {
  return now.getTime() >= new Date(NAMED_UNIT_PUBLICATION_OPEN_AT).getTime();
}
