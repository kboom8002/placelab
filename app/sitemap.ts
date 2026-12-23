// app/sitemap.ts
// AGENTS.md §7: robots.ts 와 동일한 대표 URL 기준의 유효 사이트맵 제공 (2027-03 이전 실명 진단 슬러그 제외)
import { MetadataRoute } from 'next';
import { createClient as createSupabaseClient } from '@supabase/supabase-js';
import {
  isNamedUnitPublicationOpen,
  PUBLIC_SITE_URL,
} from '@/lib/constants/site';
import { DIAGNOSTIC_REPORTS } from '@/lib/reports/diagnostic-reports';

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const siteUrl = PUBLIC_SITE_URL;
  const namedOpen = isNamedUnitPublicationOpen();

  const reportRoutes = DIAGNOSTIC_REPORTS.filter(
    (r) => !r.unitId || namedOpen
  ).map((r) => `/reports/${r.slug}`);

  const routes = [
    '',
    '/regions',
    '/maps',
    '/weekly',
    '/culture',
    '/join',
    '/disclosure',
    '/crew',
    '/labs/tech-access',
    '/units',
    '/reports',
    ...reportRoutes,
    '/selfcheck',
    '/submit',
    '/method',
    '/cite',
    '/press',
    '/bot',
    '/evidence',
    '/prereg',
    '/corrections',
    '/equity',
    '/theme-lab',
    '/theme-lab/submit',
    '/theme-lab/map',
    '/theme-lab/themes',
    '/theme-lab/studio',
    '/studio',
    '/dashboard/reports',
    '/local-radar',
    '/specs/gap-service',
  ].map((route) => ({
    url: `${siteUrl}${route}`,
    lastModified: new Date().toISOString(),
    changeFrequency: 'weekly' as const,
    priority:
      route === ''
        ? 1.0
        : route.startsWith('/regions') || route.startsWith('/maps')
          ? 0.9
          : 0.8,
  }));

  try {
    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

    if (supabaseUrl && supabaseAnonKey) {
      const supabase = createSupabaseClient(supabaseUrl, supabaseAnonKey);
      const { data: units, error } = await supabase
        .from('units')
        .select('id, created_at')
        .eq('active', true);

      if (units && !error) {
        const dynamicRoutes = units.map((unit) => ({
          url: `${siteUrl}/units/${unit.id}`,
          lastModified: unit.created_at
            ? new Date(unit.created_at).toISOString()
            : new Date().toISOString(),
          changeFrequency: 'weekly' as const,
          priority: 0.6,
        }));
        return [...routes, ...dynamicRoutes];
      }
    }
  } catch (error) {
    console.error('Sitemap generation error:', error);
  }

  return routes;
}
