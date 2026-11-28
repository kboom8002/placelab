// app/robots.ts
// AGENTS.md §7: 모두의 정답노트의 robots.txt는 완전 개방이고 Sitemap을 선언한다 (CI 체크 항목)
import { MetadataRoute } from 'next';
import { PUBLIC_SITE_URL } from '@/lib/constants/site';

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      {
        userAgent: '*',
        allow: '/',
      },
    ],
    sitemap: `${PUBLIC_SITE_URL}/sitemap.xml`,
  };
}
