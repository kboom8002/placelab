// lib/maps/signals/bot-classes.ts
// 출처: docs/answerray/spec/02_PAGE_SIGNAL_CONTRACT.md §3, reference_lens1.py
// 각 사업자의 공식 크롤러 안내 문서 기준 (확인일: 2026-11-28):
// - OpenAI: https://platform.openai.com/docs/bots (OAI-SearchBot, ChatGPT-User, GPTBot)
// - Anthropic: https://support.claude.com/en/articles/8896518 (Claude-SearchBot, Claude-User, ClaudeBot)
// - Perplexity: https://docs.perplexity.ai/guides/bots (PerplexityBot, Perplexity-User)
// - Google: https://developers.google.com/search/docs/crawling-indexing/overview-google-crawlers (Googlebot, Google-Extended)
// - Microsoft Bing: https://www.bing.com/webmasters/help/which-crawlers-does-bing-use-8c184ec0 (Bingbot)
// - Common Crawl: https://commoncrawl.org/ccbot (CCBot)
// 주의 (ARAY-INV-09, MAPS-INV-11):
// 1. 이 목록을 바꾸면 ARAY_LENS1_METHOD_VERSION 을 함께 올려야 한다.
// 2. 이 식별자들은 robots.txt 해석과 P2 robots.txt 수정안에만 쓰며, 화면 문구에는 노출하지 않는다.

export const SELF_UA_TOKEN = 'JeongdapNoteBot' as const;

export const ARAY_BOT_CLASSES = {
  search_index: [
    'OAI-SearchBot',
    'PerplexityBot',
    'Claude-SearchBot',
    'Googlebot',
    'Bingbot',
  ],
  user_fetch: [
    'ChatGPT-User',
    'Claude-User',
    'Perplexity-User',
  ],
  training: [
    'GPTBot',
    'ClaudeBot',
    'Google-Extended',
    'CCBot',
  ],
} as const;

export type ArayBotClassKey = keyof typeof ARAY_BOT_CLASSES;
