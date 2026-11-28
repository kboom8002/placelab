// app/api/measure/stream/[jobId]/route.ts
// 실시간 측정 진행도 SSE 스트리밍 API (SRV-02: 원자적 작업 선점으로 재연결 시 중복 AI 과금 원천 차단)

import { NextRequest } from 'next/server';
import {
  completeJob,
  failJob,
  getMeasureJob,
  tryClaimQueuedJobForExecution,
  updateJobProgress,
} from '@/lib/measurement/job-manager';
import { runMeasurement, ProgressEvent } from '@/lib/measurement/runner';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 60;

export async function GET(
  _req: NextRequest,
  { params }: { params: { jobId: string } }
) {
  const { jobId } = params;
  const job = await getMeasureJob(jobId);

  if (!job) {
    return new Response(
      JSON.stringify({ error: '해당 측정 작업을 찾을 수 없습니다.' }),
      {
        status: 404,
        headers: { 'Content-Type': 'application/json' },
      }
    );
  }

  const stream = new ReadableStream({
    async start(controller) {
      const encoder = new TextEncoder();

      const sendEvent = (event: string, data: unknown) => {
        try {
          const payload = `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
          controller.enqueue(encoder.encode(payload));
        } catch {
          // stream closed by client
        }
      };

      sendEvent('ready', {
        jobId: job.id,
        agencyHandle: job.agencyHandle,
        agencyName: job.agencyName,
        providers: job.providers,
        status: job.status,
      });

      if (job.status === 'done' && job.result) {
        sendEvent('complete', {
          jobId: job.id,
          result: job.result,
          vipReport: job.vipReport,
          techReport: job.techReport,
        });
        controller.close();
        return;
      }

      if (job.status === 'failed') {
        sendEvent('error', { message: job.error || '측정이 실패 상태입니다.' });
        controller.close();
        return;
      }

      // 원자적 선점 시도: 이미 다른 요청이 running 중이면 재실행하지 않고 상태만 폴링 스트리밍
      const claimed = await tryClaimQueuedJobForExecution(job.id);
      if (!claimed) {
        for (let tick = 0; tick < 30; tick++) {
          await new Promise((r) => setTimeout(r, 1500));
          const latest = await getMeasureJob(job.id);
          if (!latest) break;
          if (latest.progress) {
            sendEvent('progress', latest.progress);
          }
          if (latest.status === 'done' && latest.result) {
            sendEvent('complete', {
              jobId: latest.id,
              result: latest.result,
              vipReport: latest.vipReport,
              techReport: latest.techReport,
            });
            controller.close();
            return;
          }
          if (latest.status === 'failed') {
            sendEvent('error', {
              message: latest.error || '측정 작업이 실패했습니다.',
            });
            controller.close();
            return;
          }
        }
        controller.close();
        return;
      }

      try {
        const result = await runMeasurement({
          agencyKey: job.agencyHandle,
          providers: job.providers,
          models: job.models,
          questionSet: job.questionSet,
          repetitions: job.repetitions,
          channel: job.channel as any,
          simulation: job.simulation,
          onProgress: async (progressEvent: ProgressEvent) => {
            await updateJobProgress(job.id, progressEvent);
            sendEvent('progress', progressEvent);
          },
        });

        await completeJob(job.id, result);

        sendEvent('complete', {
          jobId: job.id,
          result,
          vipReport: result.vipReport,
          techReport: result.technicalReport,
          summary: {
            agency: result.agency,
            providers: result.providers,
            totalApiCalls: result.totalApiCalls,
            durationMs: result.durationMs,
          },
        });

        controller.close();
      } catch (err) {
        const errMsg =
          err instanceof Error
            ? err.message
            : '측정 실행 중 예외가 발생했습니다.';
        await failJob(job.id, errMsg);
        sendEvent('error', { message: errMsg });
        controller.close();
      }
    },
  });

  return new Response(stream, {
    headers: {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no',
    },
  });
}
