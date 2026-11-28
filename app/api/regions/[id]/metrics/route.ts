// app/api/regions/[id]/metrics/route.ts
// §13 · FR-121: GET /api/regions/[id]/metrics (PublicMetricPair + RoundStamp; 2027-03 이전 403 측정 전 · INV-14 · INV-16 · INV-17)
import { NextRequest, NextResponse } from 'next/server';
import {
  canPublishNamedUnitMetrics,
  JEONGDAP_METHOD_VERSION,
  PUBLICATION_STATE_LABELS,
  UNMEASURED_REGION_NOTICE,
} from '@/lib/jeongdap';
import { queryUnitPublicMetricPair } from '@/lib/jeongdap/probe-repository';
import { resolveCanonicalUnitId } from '@/lib/units/resolver';

export async function GET(
  _req: NextRequest,
  { params }: { params: { id: string } }
) {
  const unitId = params.id;
  const nowIso = new Date().toISOString().slice(0, 10);

  if (!canPublishNamedUnitMetrics(nowIso)) {
    return NextResponse.json(
      {
        unitId,
        publicationState: PUBLICATION_STATE_LABELS.before_measurement,
        message: UNMEASURED_REGION_NOTICE,
      },
      { status: 403 }
    );
  }

  const canonicalId = (await resolveCanonicalUnitId(unitId)) ?? unitId;
  const metricPair = await queryUnitPublicMetricPair(canonicalId);

  return NextResponse.json({
    unitId: canonicalId,
    publicationState: metricPair
      ? PUBLICATION_STATE_LABELS.published
      : PUBLICATION_STATE_LABELS.before_measurement,
    metrics: metricPair,
    roundStamp: metricPair
      ? {
          methodVersion: JEONGDAP_METHOD_VERSION,
          asOfDate: nowIso,
          disasterExcluded: true,
        }
      : null,
  });
}
