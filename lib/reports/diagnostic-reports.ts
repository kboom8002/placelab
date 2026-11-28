// lib/reports/diagnostic-reports.ts
// 방법론 매뉴얼 및 사전 등록 탐색 기록 메타데이터 카탈로그
// 불변식 준수:
// - INV-15: 점유율(SoV) 지표 및 서열 비교 금지
// - INV-17: 2027-03 이전 실명 지자체 수치 비공개 게이트 강제
// - AGENTS.md §4 · K13 §3: 금지어 및 특정 지자체 부정 산문 금지

import { isNamedUnitPublicationOpen } from '@/lib/constants/site';

export interface DiagnosticReportMeta {
  slug: string;
  title: string;
  subtitle: string;
  unitId?: string;
  unitName: string;
  region: string;
  date: string;
  slots: number;
  officialCitationSummary: string;
  groundingSummary: string;
  keyFocus: string;
  scopeNote: string;
  reportPath: string;
  jsonPath?: string;
  specOutputPath?: string;
  category:
    | 'all'
    | 'industry_military'
    | 'tourism_healing'
    | 'metropolitan_admin'
    | 'strategy_playbook'
    | 'spec_output';
  tags: string[];
}

export const DIAGNOSTIC_REPORTS: DiagnosticReportMeta[] = [
  {
    slug: 'playbook-2026-09',
    title: '공공기관 공식 문서 기계 가독성 정비 표준 안내서',
    subtitle:
      '공식 누리집 문서가 생성형 AI 검색의 첫 근거로 정확히 읽히도록 돕는 공개 기술 규격 안내 (무료 공개 자료)',
    unitName: '공통 공개 지침',
    region: '공통',
    date: '2026-09-09',
    slots: 60,
    officialCitationSummary: '출처 4단 기준',
    groundingSummary: '검색 증강(on) 표준',
    keyFocus: 'HTML 표·정의 목록 구조화 · Schema.org JSON-LD · robots.txt 개방 점검',
    scopeNote:
      '본 문서는 무료 공개 기술 안내서이며 특정 기관 대상 유료 컨설팅 상품이 아닙니다 (A원칙).',
    reportPath: 'docs/지자체-AEO-GEO-실전대응-통합매뉴얼.md',
    category: 'strategy_playbook',
    tags: ['공개지침', 'Schema.org', 'robots.txt', '기계가독성'],
  },
  {
    slug: 'spec-suwon-2026-09',
    title: '기준 단위 파일럿 규격 검증 기록 (2027-03 공표 전 비공개)',
    subtitle:
      '4칸 파이프라인(수집→추출→판정→산출) 도구 타당도 사전 점검 기록 — 1차 공표 약속(2027-03) 전까지 단위별 실명 수치는 비공개합니다.',
    unitId: 'lg-41110',
    unitName: '수원시 (2027-03 공표 전)',
    region: '경기도',
    date: '2026-09-14',
    slots: 30,
    officialCitationSummary: '측정 전 (2027-03 공개 예정)',
    groundingSummary: '방법론 v1.0 검증용',
    keyFocus: '출처 4단 판정 규칙 및 공급 공백 분리 검증',
    scopeNote:
      '1차 사전 등록 공표 약속(INV-17)에 따라 2027-03 이전에는 단위 실명 수치를 공개하지 않습니다.',
    reportPath: 'docs/L2-수원시-spec-v10-종합진단-2026-09.md',
    specOutputPath: 'docs/measurement-spec/outputs/OUT-AG-0076-2026Q3.json',
    category: 'spec_output',
    tags: ['파일럿검증', '출처4단', '공급공백분리'],
  },
];

/**
 * INV-17: 2027-03 이전에는 실명 단위(unitId가 지정된) 리포트를 공개 목록에서 제외한다.
 */
export function getPublicDiagnosticReports(
  now: Date = new Date()
): DiagnosticReportMeta[] {
  if (isNamedUnitPublicationOpen(now)) {
    return DIAGNOSTIC_REPORTS;
  }
  return DIAGNOSTIC_REPORTS.filter((r) => !r.unitId);
}

export function getReportBySlug(slug: string): DiagnosticReportMeta | undefined {
  return DIAGNOSTIC_REPORTS.find((r) => r.slug === slug);
}

export function getReportByUnitId(
  unitId: string,
  now: Date = new Date()
): DiagnosticReportMeta | undefined {
  if (!isNamedUnitPublicationOpen(now)) {
    return undefined;
  }
  return DIAGNOSTIC_REPORTS.find((r) => r.unitId === unitId);
}

export function getReportsByCategory(
  category: string,
  now: Date = new Date()
): DiagnosticReportMeta[] {
  const visible = getPublicDiagnosticReports(now);
  if (category === 'all') return visible;
  return visible.filter((r) => r.category === category);
}
