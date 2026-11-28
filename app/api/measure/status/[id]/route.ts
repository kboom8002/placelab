// app/api/measure/status/[id]/route.ts
// 측정 진행 상태 조회 API (SRV-01 식별자 검증 · DB 우선 조회)
import { NextRequest, NextResponse } from 'next/server';
import * as fs from 'fs';
import * as path from 'path';
import { createAdminClient } from '@/lib/supabase/server';

const SAFE_ID_RE = /^[a-zA-Z0-9_-]{1,80}$/;

export async function GET(
  _request: NextRequest,
  { params }: { params: { id: string } }
) {
  const measurementId = params.id?.trim() ?? '';
  if (!SAFE_ID_RE.test(measurementId)) {
    return NextResponse.json(
      { error: 'Invalid measurement identifier' },
      { status: 400 }
    );
  }

  try {
    const admin = createAdminClient();
    if (/^[0-9a-f-]{36}$/i.test(measurementId)) {
      const { data: job } = await admin
        .from('measure_jobs')
        .select('id, agency_name, status, progress, error, started_at, completed_at')
        .eq('id', measurementId)
        .maybeSingle();

      if (job) {
        return NextResponse.json({
          measurement_id: job.id,
          status: job.status,
          progress: job.progress ?? {},
          error: job.error ?? null,
          unit_name: job.agency_name,
          started_at: job.started_at,
          completed_at: job.completed_at,
        });
      }
    }

    const { data: aeoRow } = await admin
      .from('aeo_measurements')
      .select('id, unit_name, status, total_queries, error_count, started_at, completed_at')
      .eq('id', measurementId)
      .maybeSingle();

    if (aeoRow) {
      return NextResponse.json({
        measurement_id: aeoRow.id,
        status: aeoRow.status,
        progress: { total: aeoRow.total_queries ?? 0 },
        errors: aeoRow.error_count ?? 0,
        unit_name: aeoRow.unit_name,
        started_at: aeoRow.started_at,
        completed_at: aeoRow.completed_at,
      });
    }
  } catch {
    // DB 미연결 시 읽기 전용 파일 폴백
  }

  const baseDir = path.resolve(process.cwd(), 'docs', 'aeo-measurements');
  const statusFile = path.resolve(baseDir, `${measurementId}.json`);

  if (!statusFile.startsWith(baseDir + path.sep) || !fs.existsSync(statusFile)) {
    return NextResponse.json(
      { error: 'Measurement not found', measurement_id: measurementId },
      { status: 404 }
    );
  }

  try {
    const data = JSON.parse(fs.readFileSync(statusFile, 'utf-8'));
    return NextResponse.json({
      measurement_id: measurementId,
      status: data.measurement?.status || 'unknown',
      progress: {
        completed: data.results?.length || 0,
        total: data.measurement?.total_queries || 0,
        current_tier: data.measurement?.current_tier || null,
      },
      errors: data.measurement?.error_count || 0,
      unit_name: data.measurement?.unit_name,
      started_at: data.measurement?.started_at,
      completed_at: data.measurement?.completed_at,
    });
  } catch {
    return NextResponse.json(
      { error: 'Failed to read measurement data' },
      { status: 500 }
    );
  }
}
