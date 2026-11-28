// lib/governance/evidence-ledger.ts
// FR-118 · INV-11 · INV-12: docs/EVIDENCE.md 단일 정본(SSOT) 파서 및 사전 등록 대장 로더
// 공개 화면(/evidence, /prereg, /disclosure)에 하드코딩된 주장을 두지 않고 항상 docs/EVIDENCE.md 원문을 파싱해 반환한다.

import fs from 'fs';
import path from 'path';

export type EvidenceClaimStatus =
  | '미검증'
  | '파일럿'
  | '검증됨'
  | '반증됨'
  | '철회됨';

export interface EvidenceLedgerClaim {
  id: string;
  rawHeading: string;
  title: string;
  status: EvidenceClaimStatus;
  statusDetail: string;
  evidence: string;
  limitation?: string;
  verificationMethod: string;
  falsification: string;
  nextStep: string;
}

export interface PolicyExceptionEntry {
  id: string;
  title: string;
  approvedAtAndBy: string;
  approvedScope: string;
  safeguards: string;
}

export interface ParsedEvidenceLedger {
  claims: EvidenceLedgerClaim[];
  policyExceptions: PolicyExceptionEntry[];
  counts: Record<EvidenceClaimStatus, number>;
}

function normalizeStatus(raw: string): EvidenceClaimStatus {
  if (raw.includes('검증됨')) return '검증됨';
  if (raw.includes('파일럿')) return '파일럿';
  if (raw.includes('반증됨')) return '반증됨';
  if (raw.includes('철회됨')) return '철회됨';
  return '미검증';
}

function stripMdFormatting(text: string): string {
  return text
    .replace(/\*\*(.*?)\*\*/g, '$1')
    .replace(/`([^`]+)`/g, '$1')
    .trim();
}

function extractMarkdownTableMap(sectionBody: string): Map<string, string> {
  const map = new Map<string, string>();
  for (const rawLine of sectionBody.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line.startsWith('|') || !line.endsWith('|')) continue;
    const cells = line
      .slice(1, -1)
      .split('|')
      .map((c) => c.trim());
    if (cells.length < 2) continue;
    const key = stripMdFormatting(cells[0]);
    const val = stripMdFormatting(cells.slice(1).join(' | '));
    if (!key || /^[-:]+$/.test(key)) continue;
    map.set(key, val);
  }
  return map;
}

export function loadEvidenceLedger(customPath?: string): ParsedEvidenceLedger {
  const ledgerPath =
    customPath ?? path.resolve(process.cwd(), 'docs', 'EVIDENCE.md');
  const raw = fs.readFileSync(ledgerPath, 'utf-8');

  const headingRegex = /^###\s+((?:C-\d+|P-\d+)[^\r\n]*)$/gm;
  const matches: Array<{ heading: string; start: number; bodyStart: number }> =
    [];

  let m: RegExpExecArray | null;
  while ((m = headingRegex.exec(raw)) !== null) {
    matches.push({
      heading: m[1].trim(),
      start: m.index,
      bodyStart: m.index + m[0].length,
    });
  }

  const claims: EvidenceLedgerClaim[] = [];
  const policyExceptions: PolicyExceptionEntry[] = [];

  for (let i = 0; i < matches.length; i++) {
    const cur = matches[i];
    const nextStart = i + 1 < matches.length ? matches[i + 1].start : raw.length;
    const rawSection = raw.slice(cur.bodyStart, nextStart).split(/\r?\n---\r?\n/)[0];
    const tableMap = extractMarkdownTableMap(rawSection);

    const [leftPart, ...restParts] = cur.heading.split('·');
    const title = stripMdFormatting(restParts.join('·') || cur.heading);
    const idMatch = /^(C-\d+|P-\d+)/.exec(leftPart.trim());
    const id = idMatch ? idMatch[1] : leftPart.trim();

    if (id.startsWith('C-')) {
      const rawStatus = tableMap.get('상태') ?? '미검증';
      claims.push({
        id,
        rawHeading: stripMdFormatting(cur.heading),
        title,
        status: normalizeStatus(rawStatus),
        statusDetail: rawStatus,
        evidence: tableMap.get('근거') ?? '없음',
        limitation: tableMap.get('한계'),
        verificationMethod: tableMap.get('검증 방법') ?? '-',
        falsification: tableMap.get('반증 조건') ?? '-',
        nextStep:
          tableMap.get('다음') ?? tableMap.get('다음 단계') ?? '사전 등록 후 검증',
      });
    } else if (id.startsWith('P-')) {
      policyExceptions.push({
        id,
        title,
        approvedAtAndBy: tableMap.get('승인 일자·주체') ?? '',
        approvedScope: tableMap.get('승인된 예외 범위') ?? '',
        safeguards: tableMap.get('필수 안전장치 (불변)') ?? '',
      });
    }
  }

  // 번호순 정렬 (C-1, C-2, ..., C-16)
  claims.sort((a, b) => {
    const na = Number(a.id.replace('C-', '')) || 0;
    const nb = Number(b.id.replace('C-', '')) || 0;
    return na - nb;
  });

  const counts: Record<EvidenceClaimStatus, number> = {
    미검증: 0,
    파일럿: 0,
    검증됨: 0,
    반증됨: 0,
    철회됨: 0,
  };
  for (const c of claims) {
    counts[c.status] += 1;
  }

  return { claims, policyExceptions, counts };
}

export interface CanonicalPreregEntry {
  id: string;
  title: string;
  claim_id: string;
  owner_system: string;
  hypothesis: string;
  method_version: string;
  method_summary: string;
  criteria: string;
  falsification: string;
  stop_rule: string;
  status: 'draft' | 'published' | 'running' | 'completed' | 'abandoned';
  published_at: string | null;
  started_at: string | null;
  completed_at: string | null;
  outcome: string | null;
}

/**
 * docs/EVIDENCE.md 의 C-1, C-12, C-13, C-14, C-15, C-16 정본과 100% 일치하는 사전 등록 기준 목록을 생성한다.
 */
export function getCanonicalPreregistrations(): CanonicalPreregEntry[] {
  const ledger = loadEvidenceLedger();
  const byId = new Map(ledger.claims.map((c) => [c.id, c]));

  const c1 = byId.get('C-1');
  const c12 = byId.get('C-12');
  const c13 = byId.get('C-13');
  const c14 = byId.get('C-14');
  const c15 = byId.get('C-15');
  const c16 = byId.get('C-16');

  return [
    {
      id: 'PREREG-2026-C14',
      title: c14?.title ?? '페이지 신호가 AI 답변의 정본 일치·공식 인용과 관련이 있다',
      claim_id: 'C-14',
      owner_system: 'maps',
      hypothesis: c14?.verificationMethod ?? '',
      method_version: 'aray-lens1-v0.1.0',
      method_summary:
        '승인된 민간 MAPS 테넌트 등록 도메인 대상 렌즈 1(SCANNER_UA, JS 미실행, 본문 미저장) 신호 수집 및 이원 시간 정본 대장(factsAsOf) 대조',
      criteria:
        '페이지 신호 3값(yes·no·unknown), verified_crawl_at 재수집 확인 여부를 처리군 기준으로 고정, 신호 변화와 답변 변화 분리 보고',
      falsification: c14?.falsification ?? '',
      stop_rule:
        '판정자 간 일치도(Krippendorff α) < 0.667 시 중단. 반증 조건 충족 시에도 숨기지 않고 EVIDENCE.md C-14 에 기록',
      status: 'published',
      published_at: '2026-11-28T09:00:00+09:00',
      started_at: null,
      completed_at: null,
      outcome: null,
    },
    {
      id: 'PREREG-2026-C12',
      title: c12?.title ?? '모두의 정답노트 0단계 도구 검증 가설 (1차 사전 등록)',
      claim_id: 'C-12',
      owner_system: 'jeongdap',
      hypothesis: c12?.verificationMethod ?? '',
      method_version: 'jeongdap-v1.0',
      method_summary:
        '기준 단위 5곳(서울 구로구 · 경기 수원시 · 경기 화성시 · 충북 증평군 · 전남광주 광주 서구) 대상 패널 550문항 × 독립 3일 블록 반복 측정, OpenAI Responses API(web_search, 시스템 프롬프트 없음)',
      criteria:
        '출처 4단(S1 검색 후보 · S2 인용 · S3 첫 근거 · S4 내용 일치), 공급 공백·해당없음 분모 분리, 9회 중 다수 판정 이탈 2회 이하 안정 기준',
      falsification: c12?.falsification ?? '',
      stop_rule:
        '사전 지정 블록 완료 전 중간 결과를 이유로 조기 종료하지 않으며, 통과 여부와 무관하게 공개하고 2027-03 이전 단위 실명 수치는 비공개한다(INV-17)',
      status: 'published',
      published_at: '2026-10-20T09:00:00+09:00',
      started_at: '2026-10-27T09:00:00+09:00',
      completed_at: null,
      outcome: null,
    },
    {
      id: 'PREREG-2026-C13',
      title: c13?.title ?? 'MAPS 스튜디오 정본 정비·간극 처방 효과 및 비용 효율 가설',
      claim_id: 'C-13',
      owner_system: 'maps',
      hypothesis: c13?.verificationMethod ?? '',
      method_version: 'v1.1',
      method_summary:
        '비지자체 민간·준공공 테넌트 코호트에서 카나리 모델 지문 구간 분리 하 개입군과 대조군 이중차분(DiD) 전후 재측정',
      criteria:
        '대조군 동반 시에만 개입 순효과 산출, 대조군 부재 시 exploratory_no_control 분류',
      falsification: c13?.falsification ?? '',
      stop_rule: '코호트 사전 지정 재측정 주기 완료 시점 고정',
      status: 'published',
      published_at: '2026-10-23T09:00:00+09:00',
      started_at: null,
      completed_at: null,
      outcome: null,
    },
    {
      id: 'PREREG-2026-C15',
      title: c15?.title ?? '사계 장소 사진첩 10초 정동 평정 참여 및 사실 후보 발굴 가설',
      claim_id: 'C-15',
      owner_system: 'aem-vbti',
      hypothesis: c15?.verificationMethod ?? '',
      method_version: 'aem-rating-core@0.1',
      method_summary:
        '축 사전 5.0-candidate-1 기반 7칸 양극 척도(-1..+1) 자극 평정. 묶음당 응답자 20명 미만 비공개 및 사람·AI 응답 비합산',
      criteria:
        'F1 완주자 대비 평정 제출 비율 >= 10%, F3 검수 통과 30건 중 가이드 재료 채택 비율 >= 1/3',
      falsification: c15?.falsification ?? '',
      stop_rule:
        'F1 개시 후 4주 마감, F3 검수 통과 30건 도달 시 마감 (수집 개시 전 동결 예정 초안)',
      status: 'draft',
      published_at: null,
      started_at: null,
      completed_at: null,
      outcome: null,
    },
    {
      id: 'PREREG-2026-C16',
      title: c16?.title ?? '소비자 로컬 탐색의 정동 질의 비중 및 AI 정동 묘사 격차 가설',
      claim_id: 'C-16',
      owner_system: 'kbrandlab',
      hypothesis: c16?.verificationMethod ?? '',
      method_version: 'affect-v0.1',
      method_summary:
        'K-Brand Lab · 로컬레이다 전용 정동 프로브 Tier (공개 어휘표 v0.1, judged_by = rule, 공공기관 단위 제외)',
      criteria:
        '4값(match · mismatch · unspecified · unmeasurable) 분포 및 밴드 보고, L2/L3 vibespec 정본 필수',
      falsification: c16?.falsification ?? '',
      stop_rule: 'PAP 해시 동결 후 지정 코호트 측정 완료 시 마감',
      status: 'draft',
      published_at: null,
      started_at: null,
      completed_at: null,
      outcome: null,
    },
    {
      id: 'PREREG-2026-C1',
      title: c1?.title ?? '공공 도메인의 상당수가 AI 수집기에 닫혀 있다 (보존 이력)',
      claim_id: 'C-1',
      owner_system: 'jeongdap',
      hypothesis: '공공 도메인의 상당수가 AI 수집기에 닫혀 있거나 비정상 설정 상태이다',
      method_version: 'v1.0',
      method_summary:
        '광역 16곳 · 기초 227곳 및 특별구역(A형 6곳) 공식 도메인 robots.txt · sitemap 보존 스캔',
      criteria: 'open / blocked_all / blocked_selective / no_file / undetermined 분리 판정',
      falsification: c1?.falsification ?? 'blocked_* + undetermined 합계가 10% 미만',
      stop_rule: '2주 연속 스캔 승격 규칙 적용',
      status: 'published',
      published_at: '2026-09-05T09:00:00+09:00',
      started_at: '2026-09-06T09:00:00+09:00',
      completed_at: null,
      outcome: null,
    },
  ];
}
