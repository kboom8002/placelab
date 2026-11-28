// lib/maps/signals/robots.ts
// RFC 9309 방식 robots.txt 해석기 및 수집기 3분류 판정기 (순수 모듈)
// 출처: docs/answerray/spec/02_PAGE_SIGNAL_CONTRACT.md §3~§4, reference_lens1.py
// 불변식: INV-2 (undetermined 와 사유 동반), INV-5 (차단 우회 금지), WP00 F-8 (공익 트랙 기존 함수 미수정)

import {
  ARAY_BOT_CLASSES,
  SELF_UA_TOKEN,
  type ArayBotClassKey,
} from './bot-classes';
import type {
  RobotsClassVerdict,
  RobotsUndeterminedReason,
} from './contract';

export interface RobotsRule {
  kind: 'allow' | 'disallow';
  pattern: string;
}

export interface RobotsGroup {
  agents: string[];
  rules: RobotsRule[];
}

export interface ParsedRobots {
  groups: RobotsGroup[];
  sitemapDeclared: boolean;
}

export interface RobotsVerdictBundle {
  verdicts: Record<ArayBotClassKey, RobotsClassVerdict>;
  undeterminedReason: RobotsUndeterminedReason | null;
  sitemapDeclared: boolean;
  selfAllowed: boolean | null;
}

export function parseRobots(text: string | null | undefined): ParsedRobots {
  const groups: RobotsGroup[] = [];
  let agents: string[] = [];
  let rules: RobotsRule[] = [];
  let seenRule = false;
  let sitemapDeclared = false;

  for (const raw of (text ?? '').split(/\r?\n/)) {
    const line = raw.split('#', 1)[0].trim();
    const colonIdx = line.indexOf(':');
    if (colonIdx === -1) continue;

    const key = line.slice(0, colonIdx).trim().toLowerCase();
    const val = line.slice(colonIdx + 1).trim();

    if (key === 'user-agent') {
      if (seenRule) {
        groups.push({ agents, rules });
        agents = [];
        rules = [];
        seenRule = false;
      }
      agents.push(val.toLowerCase());
    } else if (key === 'allow' || key === 'disallow') {
      seenRule = true;
      if (agents.length > 0) {
        rules.push({ kind: key, pattern: val });
      }
    } else if (key === 'sitemap') {
      sitemapDeclared = true;
    }
  }

  if (agents.length > 0) {
    groups.push({ agents, rules });
  }

  return { groups, sitemapDeclared };
}

function patternToRegex(pattern: string): RegExp {
  const anchored = pattern.endsWith('$');
  const body = anchored ? pattern.slice(0, -1) : pattern;
  let out = '';
  for (const ch of body) {
    if (ch === '*') {
      out += '.*';
    } else {
      out += ch.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    }
  }
  return new RegExp('^' + out + (anchored ? '$' : ''));
}

export function isAllowed(
  groups: readonly RobotsGroup[],
  uaToken: string,
  urlPath: string
): boolean {
  const token = uaToken.toLowerCase();
  let chosen = groups
    .filter((g) => g.agents.includes(token))
    .map((g) => g.rules);
  if (chosen.length === 0) {
    chosen = groups.filter((g) => g.agents.includes('*')).map((g) => g.rules);
  }

  let bestLen = -1;
  let bestKind: 'allow' | 'disallow' = 'allow';

  for (const rules of chosen) {
    for (const { kind, pattern } of rules) {
      if (pattern === '') continue; // 빈 Disallow 는 제한 없음
      if (patternToRegex(pattern).test(urlPath)) {
        const len = pattern.length;
        if (len > bestLen || (len === bestLen && kind === 'allow')) {
          bestLen = len;
          bestKind = kind;
        }
      }
    }
  }

  return bestKind === 'allow';
}

export function robotsVerdicts(
  robotsStatus: number | null | undefined,
  robotsText: string | null | undefined,
  urlPath: string
): RobotsVerdictBundle {
  if (robotsStatus === 404 || robotsStatus === 410) {
    return {
      verdicts: {
        search_index: 'no_file',
        user_fetch: 'no_file',
        training: 'no_file',
      },
      undeterminedReason: null,
      sitemapDeclared: false,
      selfAllowed: true,
    };
  }

  if (robotsStatus !== 200) {
    const undeterminedReason: RobotsUndeterminedReason =
      robotsStatus == null
        ? 'robots_timeout'
        : robotsStatus >= 500 && robotsStatus <= 599
          ? 'robots_5xx'
          : 'robots_unexpected_status';

    return {
      verdicts: {
        search_index: 'undetermined',
        user_fetch: 'undetermined',
        training: 'undetermined',
      },
      undeterminedReason,
      sitemapDeclared: false,
      selfAllowed: null,
    };
  }

  const { groups, sitemapDeclared } = parseRobots(robotsText);
  const verdicts = {} as Record<ArayBotClassKey, RobotsClassVerdict>;

  for (const cls of Object.keys(ARAY_BOT_CLASSES) as ArayBotClassKey[]) {
    const bots = ARAY_BOT_CLASSES[cls];
    const allowedFlags = bots.map((b) => isAllowed(groups, b, urlPath));
    if (allowedFlags.every(Boolean)) {
      verdicts[cls] = 'open';
    } else if (!allowedFlags.some(Boolean)) {
      verdicts[cls] = 'blocked_all';
    } else {
      verdicts[cls] = 'blocked_selective';
    }
  }

  return {
    verdicts,
    undeterminedReason: null,
    sitemapDeclared,
    selfAllowed: isAllowed(groups, SELF_UA_TOKEN, urlPath),
  };
}
