// lib/kplacelab2/rankings/inputs-manifest.ts
// KRWP01 · KR-01 · KR-08: 공개 계산 입력 목록(inputs.json) 생성기 및 ADR-0046 출력 잠금 가드
// 허용 종류는 observation_ledger_row 와 judgment_record 두 가지뿐이다.

import crypto from 'node:crypto';
import { assertRankingOutputUnlocked } from './scope-guard';
import {
  PublicInputContaminationError,
  RevisionMismatchError,
  type PublicInputEntry,
  type PublicInputRecordKind,
  type PublicInputsManifest,
} from './types';

export const ALLOWED_PUBLIC_INPUT_KINDS = new Set<string>([
  'observation_ledger_row',
  'judgment_record',
]);

export function buildPublicInputsManifest(params: {
  cycleId: string;
  parcelSetId: string;
  revision: number;
  freezeSha256: string;
  entries: ReadonlyArray<{
    recordKind: string;
    recordId: string;
    parcelSetId: string;
    revision: number;
  }>;
  generatedAt?: string;
}): PublicInputsManifest {
  const validated: PublicInputEntry[] = [];

  for (const e of params.entries) {
    if (!ALLOWED_PUBLIC_INPUT_KINDS.has(e.recordKind)) {
      throw new PublicInputContaminationError(e.recordKind);
    }
    if (e.parcelSetId !== params.parcelSetId || e.revision !== params.revision) {
      throw new RevisionMismatchError(
        `입력 항목(${e.recordId})이 대상(${params.parcelSetId} r${params.revision})과 다른 판본(${e.parcelSetId} r${e.revision})입니다`
      );
    }
    validated.push({
      recordKind: e.recordKind as PublicInputRecordKind,
      recordId: e.recordId,
      parcelSetId: e.parcelSetId,
      revision: e.revision,
    });
  }

  validated.sort(
    (a, b) =>
      a.recordKind.localeCompare(b.recordKind) || a.recordId.localeCompare(b.recordId)
  );

  const manifestSha256 = crypto
    .createHash('sha256')
    .update(
      JSON.stringify({
        cycleId: params.cycleId,
        parcelSetId: params.parcelSetId,
        revision: params.revision,
        freezeSha256: params.freezeSha256,
        entries: validated,
      }),
      'utf8'
    )
    .digest('hex');

  return {
    cycleId: params.cycleId,
    parcelSetId: params.parcelSetId,
    revision: params.revision,
    freezeSha256: params.freezeSha256,
    entries: validated,
    manifestSha256,
    generatedAt: params.generatedAt ?? new Date().toISOString(),
  };
}

/**
 * 공개 순위 파일 생성 직전 ADR-0046 잠금 + 입력 목록 무결성을 재검사한다 (KR-T01).
 */
export function guardPublicRankingFileGeneration(params: {
  manifest: PublicInputsManifest;
  policyOverride?: boolean;
}): { allowed: true; manifestSha256: string } {
  assertRankingOutputUnlocked(params.policyOverride);

  for (const e of params.manifest.entries) {
    if (!ALLOWED_PUBLIC_INPUT_KINDS.has(e.recordKind)) {
      throw new PublicInputContaminationError(e.recordKind);
    }
    if (
      e.parcelSetId !== params.manifest.parcelSetId ||
      e.revision !== params.manifest.revision
    ) {
      throw new RevisionMismatchError(
        `공개 입력 목록 내 판본 불일치 (${e.recordId})`
      );
    }
  }

  return { allowed: true, manifestSha256: params.manifest.manifestSha256 };
}
