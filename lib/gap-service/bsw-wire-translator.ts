// lib/gap-service/bsw-wire-translator.ts
// FR-125 · ADR-0039 · K01 · X-04:
// BSW 자연 질문 슬롯 배치를 KPlaceLab ProbeRequest 40문항 이하 청크(예: 41문항 → 40 + 1)로 직렬화하고,
// 타깃 힌트(target_url·rubric·expectedAnswer) 유입을 원천 차단하며, 배치-인덱스-슬롯 대응표를 생성한다.

import crypto from 'crypto';
import type { ProbeRequestInput } from './index';

export interface BswRawSlotForWire {
  slotId?: string;
  panel: string;
  question: string;
  language: string;
  market?: string;
  surfaceId?: string;
  model?: string;
  rep?: number;
  track: 'natural' | 'injected' | 'search_off' | 'multiturn';
  target_url?: string;
  rubric?: string;
  expectedAnswer?: string;
  competitors?: string[];
}

export interface BswWireBatchItemMapping {
  batchIndex: number;
  itemIndex: number;
  slotId: string;
  panel: string;
  questionHash: string;
  language: string;
  model: string;
  rep: number;
}

export interface BswWireTranslatedBatch {
  batchIndex: number;
  correlationId: string;
  request: ProbeRequestInput;
  items: BswWireBatchItemMapping[];
}

export interface TranslateBswSlotsInput {
  baseCorrelationId: string;
  target: {
    type: 'brand' | 'product' | 'poi' | 'content_set' | 'alley';
    ref: string;
  };
  models: string[];
  affect?: boolean;
  requestedOutputs?: Array<'verdicts' | 'bands' | 'denominators'>;
  slots: readonly BswRawSlotForWire[];
  maxBatchSize?: number;
}

export class WireTranslationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'WireTranslationError';
  }
}

function sha256Hex(text: string): string {
  return crypto.createHash('sha256').update(text, 'utf8').digest('hex');
}

/**
 * BSW 자연 질문 배치를 KPlaceLab ProbeRequest 규격(1..40문항)으로 분할 직렬화한다.
 * - natural 트랙이 아닌 문항이나 빈 질문은 거부/분리한다.
 * - target_url·rubric·expectedAnswer·competitors 는 전송 페이로드에서 완전 제거한다(X-04).
 * - 혼합 언어를 한 요청에 섞어 의도치 않은 교차 실행(M×L 곱셈)을 유발하지 않도록 언어별로 묶는다.
 */
export function translateBswNaturalSlotsToProbeRequests(
  input: TranslateBswSlotsInput
): {
  batches: BswWireTranslatedBatch[];
  slotMappings: BswWireBatchItemMapping[];
  manifestSha256: string;
} {
  if (!input.slots || input.slots.length === 0) {
    throw new WireTranslationError('전송할 BSW 자연 슬롯이 비어 있습니다 (K01)');
  }
  const chunkSize = Math.min(40, Math.max(1, input.maxBatchSize ?? 40));

  const cleanModels = input.models.map((m) => m.trim()).filter(Boolean);
  if (cleanModels.length === 0) {
    throw new WireTranslationError('최소 1개 이상의 유효한 모델명이 필요합니다');
  }

  // 트랙 검증 및 조건별(언어·표면·모델) 동질 그룹 분할 (K01 §2)
  const grouped = new Map<
    string,
    Array<{
      slot: BswRawSlotForWire;
      cleanQuestion: string;
      model: string;
      surfaceId: string;
      rep: number;
      resolvedSlotId: string;
    }>
  >();

  const seenSlotIds = new Set<string>();
  const seenLogicalTuples = new Set<string>();

  input.slots.forEach((slot, idx) => {
    if (slot.track !== 'natural') {
      throw new WireTranslationError(
        `자연 발견 배치에 비자연 트랙("${slot.track}")을 혼합할 수 없습니다 (슬롯 #${idx})`
      );
    }
    const cleanQuestion = (slot.question ?? '').trim();
    if (cleanQuestion.length < 3) {
      throw new WireTranslationError(
        `문항 원문은 최소 3자 이상이어야 합니다 (슬롯 #${idx})`
      );
    }
    const lang = (slot.language ?? '').trim();
    if (!lang) {
      throw new WireTranslationError(`언어 코드가 비어 있습니다 (슬롯 #${idx})`);
    }
    const model = (slot.model ?? cleanModels[0]).trim();
    const surfaceId = (slot.surfaceId ?? 'api_websearch').trim();
    const rep = slot.rep ?? 1;
    const market = (slot.market ?? 'KR').trim();
    const resolvedSlotId =
      slot.slotId?.trim() || `bsw-slot-${idx + 1}-${sha256Hex(cleanQuestion).slice(0, 8)}`;

    if (slot.slotId?.trim()) {
      if (seenSlotIds.has(resolvedSlotId)) {
        throw new WireTranslationError(
          `중복된 슬롯 ID(${resolvedSlotId})가 전송되었습니다 (P02 · QA-04)`
        );
      }
      seenSlotIds.add(resolvedSlotId);
    }

    const tupleKey = `${slot.panel}::${sha256Hex(cleanQuestion)}::${lang}::${market}::${surfaceId}::${model}::${rep}`;
    if (seenLogicalTuples.has(tupleKey)) {
      throw new WireTranslationError(
        `동일 계획 조합(${tupleKey})을 다른 슬롯 번호로 중복 전송할 수 없습니다 (P02 · QA-04)`
      );
    }
    seenLogicalTuples.add(tupleKey);

    const groupKey = `${lang}::${surfaceId}::${model}`;
    const list = grouped.get(groupKey) ?? [];
    list.push({
      slot,
      cleanQuestion,
      model,
      surfaceId,
      rep,
      resolvedSlotId,
    });
    grouped.set(groupKey, list);
  });

  const batches: BswWireTranslatedBatch[] = [];
  const allMappings: BswWireBatchItemMapping[] = [];
  let batchIndex = 0;

  for (const [, entries] of Array.from(grouped.entries())) {
    const lang = entries[0].slot.language.trim();
    const model = entries[0].model;

    for (let offset = 0; offset < entries.length; offset += chunkSize) {
      const slice = entries.slice(offset, offset + chunkSize);
      const correlationId = `${input.baseCorrelationId}:b${batchIndex}`;
      const batchMappings: BswWireBatchItemMapping[] = slice.map((entry, itemIndex) => ({
        batchIndex,
        itemIndex,
        slotId: entry.resolvedSlotId,
        panel: entry.slot.panel,
        questionHash: sha256Hex(entry.cleanQuestion),
        language: lang,
        model,
        rep: entry.rep,
      }));

      // X-04: inline 문자열 배열에는 질문 원문만 담고 힌트/정답/URL 을 일체 싣지 않는다.
      const request: ProbeRequestInput = {
        correlationId,
        target: {
          type: input.target.type,
          ref: input.target.ref,
        },
        probeSet: {
          inline: slice.map((e) => e.cleanQuestion),
        },
        models: [model],
        languages: [lang],
        affect: input.affect ?? false,
        ...(input.requestedOutputs ? { requestedOutputs: input.requestedOutputs } : {}),
      };

      batches.push({
        batchIndex,
        correlationId,
        request,
        items: batchMappings,
      });
      allMappings.push(...batchMappings);
      batchIndex += 1;
    }
  }

  const manifestSha256 = sha256Hex(
    JSON.stringify({
      baseCorrelationId: input.baseCorrelationId,
      target: input.target,
      batches: batches.map((b) => ({
        correlationId: b.correlationId,
        inline: 'inline' in b.request.probeSet ? b.request.probeSet.inline : [],
        models: b.request.models,
        languages: b.request.languages,
      })),
    })
  );

  return {
    batches,
    slotMappings: allMappings,
    manifestSha256,
  };
}
