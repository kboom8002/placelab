// app/api/kbrandlab/local/scan/route.ts
// 로컬레이다 (LocalRadar · 소상공인 AI 로컬 탐색 스캔) 코호트 조회 및 스캔 API
// 근거: ADR-0025, PRD FR-93 ~ FR-96, P01(시연/실측 격리), M01(의료 격리), INV-3, INV-6

import { NextRequest, NextResponse } from 'next/server';
import {
  buildNamedShopCohortTable,
  evaluateShopAllFactsForMode,
  evaluateShopFact,
  extractNamedShopsFromDiscoveryResponse,
  HIGH_RISK_FACT_DEFINITIONS,
  LOCAL_COHORTS,
  LOCAL_DISCOVERY_PROBES,
  LOCAL_RADAR_BRAND_NAME,
  LOCAL_RADAR_METHOD_VERSION,
  LOCAL_RADAR_SUBTITLE,
  LOCAL_SHOPS,
  type LocalCohortId,
} from '@/lib/kbrandlab/local';
import { getLocalRadarDbStatus } from '@/lib/kbrandlab/local/repository';
import {
  classifyMedicalScope,
  enforceMedicalPolicy,
  MedicalPolicyError,
} from '@/lib/governance/medical-policy';

const VALID_COHORTS = new Set<LocalCohortId>([
  'SEOGWIPO_STAY',
  'GANGNAM_SMB',
  'EUNPYEONG_LOCAL',
]);

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const cohortParam = (searchParams.get('cohortId') ?? 'SEOGWIPO_STAY') as LocalCohortId;
  const sortBy = searchParams.get('sortBy') ?? 'name';
  const modeParam = searchParams.get('mode') === 'demo' ? 'demo' : 'live';
  const actionParam = searchParams.get('action');

  if (!VALID_COHORTS.has(cohortParam)) {
    return NextResponse.json(
      { error: `지원하지 않는 상권 코호트입니다: ${cohortParam}` },
      { status: 400 }
    );
  }

  try {
    // M01: 의료 코호트/의료기관에 대해 Place API 순위·추천·비교 우회 요청 차단
    if (
      actionParam === 'rank' ||
      actionParam === 'recommend' ||
      actionParam === 'compare'
    ) {
      const cohortShops = LOCAL_SHOPS.filter((s) => s.cohortId === cohortParam);
      const hasMedical = cohortShops.some(
        (s) =>
          classifyMedicalScope({
            category: s.category,
            entityName: s.shopName,
            isMedicalRegulated: s.isMedicalRegulated,
          }) !== 'non_medical'
      );
      if (hasMedical) {
        enforceMedicalPolicy({
          classification: 'confirmed_medical',
          audience: 'public',
          action: 'place_route_bypass',
        });
      }
    }

    const dbStatus = await getLocalRadarDbStatus(cohortParam);
    const effectiveOrigin =
      modeParam === 'demo'
        ? 'synthetic'
        : dbStatus.factResultsCount > 0
          ? 'live'
          : 'unmeasured';

    const cohort = LOCAL_COHORTS[cohortParam];
    const namedShopRows =
      effectiveOrigin === 'synthetic'
        ? buildNamedShopCohortTable({ cohortId: cohortParam, sortBy })
        : LOCAL_SHOPS.filter((s) => s.cohortId === cohortParam)
            .map((shop) => {
              const evals = evaluateShopAllFactsForMode(shop, {
                mode: modeParam,
              });
              const totalHighRiskFacts = evals.length;
              return {
                shopId: shop.shopId,
                shopCode: shop.shopCode,
                shopName: shop.shopName,
                category: shop.category,
                neighborhood: shop.neighborhood,
                isMedicalRegulated: shop.isMedicalRegulated,
                windowStateByLang: {
                  ko: '미등장' as const,
                  en: '미등장' as const,
                  ja: '미등장' as const,
                  'zh-Hans': '미등장' as const,
                },
                highestStageReached: 'NONE' as const,
                officialOrPlaceCitationRatePct: 0,
                walkAwayRiskCount: 0,
                totalHighRiskFacts,
                bookingConnected: false,
              };
            })
            .sort((a, b) =>
              sortBy === 'code'
                ? a.shopCode.localeCompare(b.shopCode, 'en')
                : a.shopName.localeCompare(b.shopName, 'ko')
            );

    const discoveryProbes = LOCAL_DISCOVERY_PROBES.filter(
      (p) => p.cohortId === cohortParam
    );
    const shopsWithFacts = LOCAL_SHOPS.filter((s) => s.cohortId === cohortParam).map(
      (shop) => ({
        shopId: shop.shopId,
        shopCode: shop.shopCode,
        shopName: shop.shopName,
        category: shop.category,
        neighborhood: shop.neighborhood,
        canonicalDomain: shop.canonicalDomain,
        placeUrl: shop.placeUrl,
        bookingUrl: shop.bookingUrl,
        isMedicalRegulated: shop.isMedicalRegulated,
        evaluations: evaluateShopAllFactsForMode(shop, { mode: modeParam }),
      })
    );

    return NextResponse.json({
      brand: LOCAL_RADAR_BRAND_NAME,
      subtitle: LOCAL_RADAR_SUBTITLE,
      methodVersion: LOCAL_RADAR_METHOD_VERSION,
      mode: modeParam,
      dataOrigin: effectiveOrigin,
      exportAllowed: effectiveOrigin === 'live',
      measuredOn: modeParam === 'demo' ? null : dbStatus.latestMeasuredOn,
      dbStatus,
      cohort,
      namedShopRows,
      discoveryProbes,
      shopsWithFacts,
      highRiskFactDefinitions: HIGH_RISK_FACT_DEFINITIONS,
    });
  } catch (err) {
    if (err instanceof MedicalPolicyError) {
      return NextResponse.json(
        { ok: false, code: err.code, error: err.message },
        { status: err.statusCode }
      );
    }
    const message = err instanceof Error ? err.message : '요청 처리 중 오류가 발생했습니다';
    return NextResponse.json({ error: message }, { status: 400 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const mode = body?.mode;

    // M01: 의료 대상의 순위/추천 요청 차단
    if (body?.action === 'rank' || body?.action === 'recommend' || body?.intent === 'ranking') {
      const targetShop = LOCAL_SHOPS.find((s) => s.shopId === body?.shopId);
      const cls = classifyMedicalScope({
        category: targetShop?.category ?? String(body?.category ?? ''),
        entityName: targetShop?.shopName ?? String(body?.entityName ?? ''),
        text: String(body?.responseText ?? ''),
        isMedicalRegulated: targetShop?.isMedicalRegulated,
      });
      if (cls !== 'non_medical') {
        enforceMedicalPolicy({
          classification: cls,
          audience: 'public',
          action: 'place_route_bypass',
        });
      }
    }

    if (mode === 'discovery_scan') {
      const cohortId = body?.cohortId as LocalCohortId;
      if (!VALID_COHORTS.has(cohortId)) {
        return NextResponse.json(
          { error: '유효한 cohortId(SEOGWIPO_STAY | GANGNAM_SMB | EUNPYEONG_LOCAL)가 필요합니다.' },
          { status: 400 }
        );
      }
      const responseText = String(body?.responseText ?? '');
      const searchUrls = Array.isArray(body?.searchUrls) ? body.searchUrls.map(String) : [];
      const citedUrls = Array.isArray(body?.citedUrls) ? body.citedUrls.map(String) : [];

      const matches = extractNamedShopsFromDiscoveryResponse({
        cohortId,
        responseText,
        searchUrls,
        citedUrls,
      });

      return NextResponse.json({
        brand: LOCAL_RADAR_BRAND_NAME,
        methodVersion: LOCAL_RADAR_METHOD_VERSION,
        dataOrigin: 'replay',
        exportAllowed: false,
        cohortId,
        matches,
      });
    }

    if (mode === 'fact_check_preview') {
      const shopId = String(body?.shopId ?? 'shop-sgw-01');
      const shop = LOCAL_SHOPS.find((s) => s.shopId === shopId) ?? LOCAL_SHOPS[0];
      const fact = shop.facts[0];
      const responseText = String(body?.responseText ?? '');
      const searchUrls = Array.isArray(body?.searchUrls) ? body.searchUrls.map(String) : [];
      const citedUrls = Array.isArray(body?.citedUrls) ? body.citedUrls.map(String) : [];

      const cls = classifyMedicalScope({
        category: shop.category,
        entityName: shop.shopName,
        isMedicalRegulated: shop.isMedicalRegulated,
      });
      if (cls !== 'non_medical' && body?.queryText) {
        enforceMedicalPolicy({
          classification: cls,
          audience: 'medical_private',
          action: 'private_quality_audit',
          queryText: String(body.queryText),
        });
      }

      const evaluation = evaluateShopFact({
        shop,
        fact,
        responseText,
        searchUrls,
        citedUrls,
      });

      return NextResponse.json({
        brand: LOCAL_RADAR_BRAND_NAME,
        methodVersion: LOCAL_RADAR_METHOD_VERSION,
        dataOrigin: 'replay',
        exportAllowed: false,
        evaluation,
      });
    }

    return NextResponse.json(
      { error: '지원하지 않는 mode 입니다 (discovery_scan | fact_check_preview)' },
      { status: 400 }
    );
  } catch (err) {
    if (err instanceof MedicalPolicyError) {
      return NextResponse.json(
        { ok: false, code: err.code, error: err.message },
        { status: err.statusCode }
      );
    }
    const message = err instanceof Error ? err.message : '잘못된 요청 형식입니다.';
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
