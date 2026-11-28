// lib/measurement/job-manager.ts
// 측정 작업(MeasureJob) 상태 관리 및 원자적 선점 큐 브릿지 (DB-06 UUID 정합 · SRV-02 중복 실행 방지)

import crypto from 'crypto';
import { createClient } from '@supabase/supabase-js';
import type { MeasurementRunnerResult, ProgressEvent } from './runner';

export interface MeasureJob {
  id: string;
  agencyHandle: string;
  agencyName: string;
  providers: ('gemini' | 'openai')[];
  models: Record<string, string>;
  questionSet: 'core' | 'custom';
  repetitions: number;
  channel: string;
  simulation: boolean;
  status: 'queued' | 'running' | 'done' | 'failed';
  progress: ProgressEvent | null;
  result: MeasurementRunnerResult | null;
  vipReport: string | null;
  techReport: string | null;
  error: string | null;
  createdAt: string;
  startedAt: string | null;
  completedAt: string | null;
}

const memoryStore = new Map<string, MeasureJob>();

function getServiceSupabaseClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return null;
  try {
    return createClient(url, key, {
      auth: { autoRefreshToken: false, persistSession: false },
    });
  } catch {
    return null;
  }
}

export async function createMeasureJob(params: {
  agencyHandle: string;
  agencyName: string;
  providers: ('gemini' | 'openai')[];
  models?: Record<string, string>;
  questionSet?: 'core' | 'custom';
  repetitions?: number;
  channel?: string;
  simulation?: boolean;
}): Promise<MeasureJob> {
  const id = crypto.randomUUID();
  const now = new Date().toISOString();

  const job: MeasureJob = {
    id,
    agencyHandle: params.agencyHandle,
    agencyName: params.agencyName,
    providers: params.providers.length > 0 ? params.providers : ['gemini'],
    models: params.models || {},
    questionSet: params.questionSet || 'core',
    repetitions: params.repetitions || 3,
    channel: params.channel || 'agency_notice',
    simulation: params.simulation || false,
    status: 'queued',
    progress: null,
    result: null,
    vipReport: null,
    techReport: null,
    error: null,
    createdAt: now,
    startedAt: null,
    completedAt: null,
  };

  memoryStore.set(id, job);

  const sb = getServiceSupabaseClient();
  if (sb) {
    const { error } = await sb.from('measure_jobs').insert({
      id,
      agency_handle: job.agencyHandle,
      agency_name: job.agencyName,
      providers: job.providers,
      models: job.models,
      question_set: job.questionSet,
      repetitions: job.repetitions,
      channel: job.channel,
      simulation: job.simulation,
      status: 'queued',
      created_at: now,
    });
    if (error) {
      console.warn('[JobManager] measure_jobs DB insert warning:', error.message);
    }
  }

  return job;
}

/**
 * SRV-02: 단일 실행자만 queued -> running 전이에 성공하도록 원자적 선점을 수행한다.
 */
export async function tryClaimQueuedJobForExecution(
  jobId: string
): Promise<boolean> {
  const now = new Date().toISOString();
  const sb = getServiceSupabaseClient();
  if (sb && /^[0-9a-f-]{36}$/i.test(jobId)) {
    try {
      const { data, error } = await sb
        .from('measure_jobs')
        .update({
          status: 'running',
          locked_at: now,
          started_at: now,
        })
        .eq('id', jobId)
        .eq('status', 'queued')
        .select('id')
        .maybeSingle();

      if (!error && data?.id) {
        const mem = memoryStore.get(jobId);
        if (mem) {
          mem.status = 'running';
          mem.startedAt = now;
        }
        return true;
      }
      if (!error && !data) {
        return false;
      }
    } catch {
      // fallback to memory check below
    }
  }

  const mem = memoryStore.get(jobId);
  if (mem && mem.status === 'queued') {
    mem.status = 'running';
    mem.startedAt = now;
    return true;
  }
  return false;
}

export async function getMeasureJob(jobId: string): Promise<MeasureJob | null> {
  const sb = getServiceSupabaseClient();
  if (sb && /^[0-9a-f-]{36}$/i.test(jobId)) {
    try {
      const { data } = await sb
        .from('measure_jobs')
        .select('*')
        .eq('id', jobId)
        .maybeSingle();

      if (data) {
        const job: MeasureJob = {
          id: data.id,
          agencyHandle: data.agency_handle,
          agencyName: data.agency_name,
          providers: data.providers,
          models: data.models,
          questionSet: data.question_set,
          repetitions: data.repetitions,
          channel: data.channel,
          simulation: data.simulation,
          status: data.status,
          progress: data.progress,
          result: data.result,
          vipReport: data.vip_report_md,
          techReport: data.tech_report_md,
          error: data.error,
          createdAt: data.created_at,
          startedAt: data.started_at,
          completedAt: data.completed_at,
        };
        memoryStore.set(jobId, job);
        return job;
      }
    } catch {}
  }

  return memoryStore.get(jobId) ?? null;
}

export async function updateJobProgress(
  jobId: string,
  progress: ProgressEvent
): Promise<void> {
  const job = memoryStore.get(jobId);
  if (job) {
    job.progress = progress;
    if (job.status === 'queued') {
      job.status = 'running';
      job.startedAt = new Date().toISOString();
    }
  }

  const sb = getServiceSupabaseClient();
  if (sb && /^[0-9a-f-]{36}$/i.test(jobId)) {
    try {
      await sb
        .from('measure_jobs')
        .update({
          status: 'running',
          progress,
          locked_at: new Date().toISOString(),
        })
        .eq('id', jobId);
    } catch {}
  }
}

export async function completeJob(
  jobId: string,
  result: MeasurementRunnerResult
): Promise<void> {
  const now = new Date().toISOString();
  const job = memoryStore.get(jobId);
  if (job) {
    job.status = 'done';
    job.result = result;
    job.vipReport = result.vipReport;
    job.techReport = result.technicalReport;
    job.completedAt = now;
  }

  const sb = getServiceSupabaseClient();
  if (sb && /^[0-9a-f-]{36}$/i.test(jobId)) {
    try {
      await sb
        .from('measure_jobs')
        .update({
          status: 'done',
          result,
          vip_report_md: result.vipReport,
          tech_report_md: result.technicalReport,
          completed_at: now,
        })
        .eq('id', jobId);
    } catch {}
  }
}

export async function failJob(jobId: string, errorMsg: string): Promise<void> {
  const now = new Date().toISOString();
  const job = memoryStore.get(jobId);
  if (job) {
    job.status = 'failed';
    job.error = errorMsg;
    job.completedAt = now;
  }

  const sb = getServiceSupabaseClient();
  if (sb && /^[0-9a-f-]{36}$/i.test(jobId)) {
    try {
      await sb
        .from('measure_jobs')
        .update({
          status: 'failed',
          error: errorMsg,
          completed_at: now,
        })
        .eq('id', jobId);
    } catch {}
  }
}
