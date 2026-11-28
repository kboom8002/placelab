// app/api/studio/checkout/route.ts
// FR-103 · FR-104 · FR-122 · ADR-0027 · MAPS-INV-05 · MAPS-INV-10 · MAPS-INV-17:
// MAPS 스토어프론트 주문/견적 생성 API (A원칙 지자체 차단 + price_status='confirmed' 게이트 + 결제 레인 DB 격리)

import crypto from 'crypto';
import { NextRequest, NextResponse } from 'next/server';
import { validateOrderCreation } from '@/lib/maps/billing/toss';
import {
  checkMapsEligibility,
  MAPS_SKU_CATALOG,
} from '@/lib/maps/core';
import type { MapsOrgType } from '@/lib/maps/core/types';
import {
  consumeRateLimit,
  extractTrustedClientIp,
} from '@/lib/security/rate-limit';
import { createAdminClient } from '@/lib/supabase/server';

export async function POST(req: NextRequest) {
  try {
    const ip = extractTrustedClientIp(req);
    const rl = await consumeRateLimit({
      scope: 'maps_studio_checkout',
      subject: ip,
      maxHits: 10,
      windowSec: 600,
    });
    if (!rl.allowed) {
      return NextResponse.json(
        { ok: false, error: '요청 한도를 초과했습니다.' },
        { status: 429 }
      );
    }

    const body = (await req.json()) as {
      orgName?: string;
      orgType?: MapsOrgType;
      domain?: string;
      sponsorDisclosure?: string;
      skuCode?: string;
      orderMode?: 'pg_checkout' | 'b2b_quote';
    };

    const orgName = (body.orgName ?? '').trim();
    const orgType = body.orgType ?? 'enterprise';
    const domain = (body.domain ?? '').trim();
    const skuCode = (body.skuCode ?? '').trim();
    const orderMode = body.orderMode ?? 'pg_checkout';

    if (!orgName || !domain || !skuCode) {
      return NextResponse.json(
        { ok: false, error: '기관명(orgName), 도메인(domain), 상품 코드(skuCode)가 필요합니다.' },
        { status: 400 }
      );
    }

    // 1. A원칙 판매 적격성 게이트 (지자체 403 차단 · INV-17 / MAPS-INV-17)
    const eligibility = checkMapsEligibility({
      orgName,
      orgType,
      domain,
      sponsorDisclosure: body.sponsorDisclosure,
    });

    if (!eligibility.eligible) {
      return NextResponse.json(
        {
          ok: false,
          eligibility,
          error: eligibility.messageKo,
        },
        { status: 403 }
      );
    }

    // 2. SKU 가격 확정 상태(price_status) 검증 (ADR-0027 / MAPS-INV-10)
    const sku = MAPS_SKU_CATALOG.find((s) => s.skuCode === skuCode);
    if (!sku) {
      return NextResponse.json(
        { ok: false, error: `존재하지 않는 SKU 코드입니다: ${skuCode}` },
        { status: 404 }
      );
    }

    const orderCheck = validateOrderCreation({ sku, orderMode });
    if (!orderCheck.allowed) {
      return NextResponse.json(
        {
          ok: false,
          error: orderCheck.reasonKo,
          priceStatus: sku.priceStatus,
        },
        { status: 422 }
      );
    }

    const orderId = `ord_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;
    let persisted = false;

    try {
      const admin = createAdminClient();
      const { error } = await admin.from('maps_billing_orders').insert({
        order_id: orderId,
        tenant_id: 'tn_hanbit_clinic_demo',
        sku_code: sku.skuCode,
        order_mode: orderMode,
        amount_krw: orderCheck.amountKrw,
        status: orderMode === 'b2b_quote' ? 'quote_requested' : 'pending_payment',
      });
      persisted = !error;
    } catch {
      persisted = false;
    }

    return NextResponse.json(
      {
        ok: true,
        persisted,
        orderId,
        orderMode,
        skuCode: sku.skuCode,
        amountKrw: orderCheck.amountKrw,
        reasonKo: orderCheck.reasonKo,
      },
      { status: 201 }
    );
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Checkout error';
    return NextResponse.json({ ok: false, error: message }, { status: 400 });
  }
}
