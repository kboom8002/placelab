// app/api/measure/report/[id]/route.ts
// 측정 보고서 조회 API (SRV-01 식별자 검증 · DB 우선 조회 · INV-6 원문 보호)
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

  // 1. measure_jobs (UUID) 또는 aeo_measurements DB 조회 우선
  try {
    const admin = createAdminClient();
    if (/^[0-9a-f-]{36}$/i.test(measurementId)) {
      const { data: job } = await admin
        .from('measure_jobs')
        .select('id, agency_name, status, result, tech_report_md, completed_at')
        .eq('id', measurementId)
        .maybeSingle();

      if (job) {
        if (job.status !== 'done') {
          return NextResponse.json(
            { error: 'Measurement not completed yet', status: job.status },
            { status: 409 }
          );
        }
        return NextResponse.json({
          report: job.result ?? null,
          tech_report_md: job.tech_report_md ?? null,
          completed_at: job.completed_at,
        });
      }
    }

    const { data: aeoRow } = await admin
      .from('aeo_measurements')
      .select('id, unit_name, status, total_queries, error_count, completed_at')
      .eq('id', measurementId)
      .maybeSingle();

    if (aeoRow) {
      if (aeoRow.status !== 'completed') {
        return NextResponse.json(
          { error: 'Measurement not completed yet', status: aeoRow.status },
          { status: 409 }
        );
      }
      return NextResponse.json({
        report: null,
        measurement: aeoRow,
      });
    }
  } catch {
    // DB 연결 실패 시 읽기 전용 정적 파일 폴백
  }

  const baseDir = path.resolve(process.cwd(), 'docs', 'aeo-measurements');
  const dataFile = path.resolve(baseDir, `${measurementId}.json`);
  if (!dataFile.startsWith(baseDir + path.sep) || !fs.existsSync(dataFile)) {
    return NextResponse.json(
      { error: 'Measurement not found', measurement_id: measurementId },
      { status: 404 }
    );
  }

  try {
    const data = JSON.parse(fs.readFileSync(dataFile, 'utf-8'));

    if (data.measurement?.status !== 'completed') {
      return NextResponse.json(
        { error: 'Measurement not completed yet', status: data.measurement?.status },
        { status: 409 }
      );
    }

    const reportFile = path.resolve(baseDir, `${measurementId}-report.json`);
    if (reportFile.startsWith(baseDir + path.sep) && fs.existsSync(reportFile)) {
      const report = JSON.parse(fs.readFileSync(reportFile, 'utf-8'));
      return NextResponse.json({ report });
    }

    return NextResponse.json({
      report: null,
      message: 'Report not yet generated.',
      raw_stats: {
        total_observations: data.results?.length || 0,
      },
    });
  } catch {
    return NextResponse.json(
      { error: 'Failed to read measurement data' },
      { status: 500 }
    );
  }
}
