// app/api/maps/weather/route.ts
// §13 · FR-121 · INV-15: GET /api/maps/weather (observe_mentions 실DB 조회 · 안정·신규만 반환, 미등장 명단·SoV·첫 셋 절대 미반환)
import { NextResponse } from 'next/server';
import { JEONGDAP_METHOD_VERSION } from '@/lib/jeongdap';
import { queryAppearingWeatherUnits } from '@/lib/jeongdap/probe-repository';

export async function GET() {
  const appearingUnits = await queryAppearingWeatherUnits();

  return NextResponse.json({
    methodVersion: JEONGDAP_METHOD_VERSION,
    allowedStates: ['안정', '신규'],
    appearingUnits,
  });
}
