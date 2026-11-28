// lib/maps/signals/artifacts/p2-robots.ts
// P2 처방 실행물: robots.txt 검색 색인 개방 수정안 생성기 (LLM 미사용 · 학습용 수집기 현행 유지)
// 출처: docs/answerray/spec/05_PRESCRIPTION_ARTIFACTS.md §3, AGENTS_addendum.md

import { ARAY_BOT_CLASSES } from '../bot-classes';
import type { RobotsClassVerdict } from '../contract';
import { getAnswerRayCopy } from '../copy';
import { isAllowed, parseRobots } from '../robots';

export interface BuildP2RobotsInput {
  host: string;
  currentRobotsTxt?: string | null;
  robotsSearchIndexVerdict: RobotsClassVerdict;
  /** 고객이 직접 입력한 Sitemap URL (없으면 추가하지 않음 — 숫자·주소 무창작) */
  sitemapUrl?: string | null;
  /** 관측 우선 주석(s2_declared_block_but_captured)이 붙은 간극이면 보조 항목으로 표시 */
  hasCapturedOverrideNote?: boolean;
}

export interface RawP2ArtifactDraft {
  content: string;
  isAuxiliary: boolean;
}

export function buildRawP2RobotsDraft(
  input: BuildP2RobotsInput
): RawP2ArtifactDraft {
  const { groups, sitemapDeclared } = parseRobots(input.currentRobotsTxt);

  const blockedSearchBots = ARAY_BOT_CLASSES.search_index.filter(
    (bot) => !isAllowed(groups, bot, '/')
  );
  const targetSearchBots =
    blockedSearchBots.length > 0
      ? blockedSearchBots
      : [...ARAY_BOT_CLASSES.search_index];

  const blockedTrainingBots = ARAY_BOT_CLASSES.training.filter(
    (bot) => !isAllowed(groups, bot, '/')
  );

  const lines: string[] = [
    `# ${input.host} robots.txt 수정안 (P2_open_robots_sitemap)`,
    `# 근거 신호: robots_search_index = ${input.robotsSearchIndexVerdict}`,
    `# 주의: ${getAnswerRayCopy('artifact.p2_note')}`,
    '',
  ];

  for (const bot of targetSearchBots) {
    lines.push(`User-agent: ${bot}`);
  }
  lines.push('Allow: /');
  lines.push('');

  lines.push('# 학습용 수집기는 귀사가 정합니다. 아래는 현재 설정을 그대로 둔 것입니다.');
  if (blockedTrainingBots.length > 0) {
    for (const tBot of blockedTrainingBots) {
      lines.push(`User-agent: ${tBot}`);
    }
    lines.push('Disallow: /');
    lines.push('');
  }

  lines.push('User-agent: *');
  lines.push('Allow: /');

  const trimmedSitemap = (input.sitemapUrl ?? '').trim();
  if (!sitemapDeclared && trimmedSitemap) {
    lines.push('');
    lines.push(`Sitemap: ${trimmedSitemap}`);
  }

  return {
    content: lines.join('\n') + '\n',
    isAuxiliary: Boolean(input.hasCapturedOverrideNote),
  };
}
