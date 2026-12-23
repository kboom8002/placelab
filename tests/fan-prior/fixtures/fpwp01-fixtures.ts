// tests/fan-prior/fixtures/fpwp01-fixtures.ts
// FPWP01 가상 픽스처 및 반례 8종 (실제 스타·브랜드·장소 이름 0건)

import crypto from 'node:crypto';
import type {
  KStarObservationInput,
  QuestionAiPerceptionBundle,
  StarEntityGovernanceMeta,
} from '../../../lib/fan-prior/types';

function canonicalSort(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(canonicalSort);
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const k of Object.keys(value as Record<string, unknown>).sort()) {
      const v = (value as Record<string, unknown>)[k];
      if (v !== undefined) out[k] = canonicalSort(v);
    }
    return out;
  }
  return value;
}

export function fixturePayloadHash(payload: unknown): string {
  return crypto
    .createHash('sha256')
    .update(JSON.stringify(canonicalSort(payload)), 'utf8')
    .digest('hex');
}

// 가상 엔티티 거버넌스 메타 (실제 아티스트 없음)
export const FIXTURE_ENTITY_GOVERNANCE: Record<string, StarEntityGovernanceMeta> = {
  'ent-lumiel': { entityId: 'ent-lumiel', entityType: 'group', isMinor: false, hasMinorMember: true },
  'ent-solaris': { entityId: 'ent-solaris', entityType: 'group', isMinor: false, hasMinorMember: false },
  'ent-aether-minor': { entityId: 'ent-aether-minor', entityType: 'solo', isMinor: true, hasMinorMember: false },
};

// ── 정상: D-MOMENT 질문 반입 묶음 (questions만 채움, 중복 뜻/언어 포함) ──
export function makeValidDmomentIngestBundle(): QuestionAiPerceptionBundle {
  const payload = {
    questions: [
      {
        question_id: 'dm-q-001',
        text: 'What is the official debut year of Lumiel?',
        lang: 'en',
        kind: 'official' as const,
        entity_id: 'ent-lumiel',
        frequency: 12,
        source: 'dmoment_starpage' as const,
      },
      {
        question_id: 'dm-q-002',
        text: '  what is the official debut year of lumiel  ',
        lang: 'en',
        kind: 'official' as const,
        entity_id: 'ent-lumiel',
        frequency: 7,
        source: 'dmoment_zero_result' as const,
      },
      {
        question_id: 'dm-q-003',
        text: 'ルミエルの公式SNSはどこですか？',
        lang: 'ja',
        kind: 'official' as const,
        entity_id: 'ent-lumiel',
        frequency: 15,
        source: 'dmoment_starpage' as const,
      },
      {
        question_id: 'dm-q-004',
        text: '¿Cuál es el álbum más reciente de Solaris?',
        lang: 'es',
        kind: 'recent' as const,
        entity_id: 'ent-solaris',
        frequency: 9,
        source: 'dmoment_starpage' as const,
      },
      {
        question_id: 'dm-q-005',
        text: 'Siapa nama fandom resmi Lumiel?',
        lang: 'id',
        kind: 'intro' as const,
        entity_id: 'ent-lumiel',
        frequency: 11,
        source: 'dmoment_zero_result' as const,
      },
      {
        question_id: 'dm-q-006',
        text: 'Lumiel rumor check question about schedule change',
        lang: 'en',
        kind: 'rumor' as const,
        entity_id: 'ent-lumiel',
        frequency: 6,
        source: 'dmoment_zero_result' as const,
      },
    ],
    perception_profiles: [],
    ai_fan_prior: [],
  };
  return {
    bundle_kind: 'question_ai_perception',
    header: {
      bundle_id: 'dm-fp-20261222-0001',
      project_id: 'dmoment-persona-loop',
      schema_version: '0.1',
      object_version: 1,
      produced_by: 'dmoment',
      occurred_from: '2026-12-15T00:00:00+09:00',
      occurred_to: '2026-12-21T23:59:59+09:00',
      available_at: '2026-12-22T01:00:00+09:00',
      payload_sha256: fixturePayloadHash(payload),
      data_origin: 'measured',
      measurement_condition: null,
      population_version: null,
      pseudonym_key_version: null,
      contains_personal_data: false,
      consent_scope: ['none'],
      age_filter: 'not_applicable',
      min_cell_n: null,
    },
    payload,
  };
}

// ── 정상: K-STAR 동결 질문 (kplacelab_probe 단독은 frequency=null) ──
export const FIXTURE_FROZEN_QUESTIONS = [
  {
    questionId: 'kpl-fp-001',
    text: 'Which songs should a new listener start with for Solaris?',
    lang: 'en',
    kind: 'intro' as const,
    entityId: 'ent-solaris',
    source: 'kplacelab_probe' as const,
    ingestChannel: 'kplacelab_probe' as const,
    bswParcelId: null,
  },
];

// ── 정상: K-STAR 실측 다회차 관측 창 (origin='live', >= 3 고유 rep) ──
export function makeValidLiveObservations(): KStarObservationInput[] {
  const baseCondJa = {
    model: 'mock-model-alpha',
    modelFamily: 'family-alpha',
    language: 'ja',
    promptVersion: 'fp-q-0.1',
    searchEnabled: true,
    observedAt: '2026-12-21T10:00:00+09:00',
  };
  const baseCondEn = {
    model: 'mock-model-alpha',
    modelFamily: 'family-alpha',
    language: 'en',
    promptVersion: 'fp-q-0.1',
    searchEnabled: true,
    observedAt: '2026-12-21T10:05:00+09:00',
  };

  return [
    // ent-lumiel ja: 4회 중 3회 correct, 1회 honest_unknown -> stable
    {
      observationId: 'obs-1',
      origin: 'live',
      entityId: 'ent-lumiel',
      entityType: 'group',
      rep: 1,
      verdict6: 'correct',
      attributeKeys: ['image.bright', 'stage.live'],
      measurementCondition: baseCondJa,
    },
    {
      observationId: 'obs-2',
      origin: 'live',
      entityId: 'ent-lumiel',
      entityType: 'group',
      rep: 2,
      verdict6: 'correct',
      attributeKeys: ['image.bright'],
      measurementCondition: baseCondJa,
    },
    {
      observationId: 'obs-3',
      origin: 'live',
      entityId: 'ent-lumiel',
      entityType: 'group',
      rep: 3,
      verdict6: 'correct',
      attributeKeys: ['image.bright', 'stage.live'],
      measurementCondition: baseCondJa,
    },
    {
      observationId: 'obs-4',
      origin: 'live',
      entityId: 'ent-lumiel',
      entityType: 'group',
      rep: 4,
      verdict6: 'honest_unknown',
      attributeKeys: [],
      measurementCondition: baseCondJa,
    },
    // ent-solaris en: 4회 중 2회 correct, 1회 outdated, 1회 confused -> unstable
    {
      observationId: 'obs-5',
      origin: 'live',
      entityId: 'ent-solaris',
      entityType: 'group',
      rep: 1,
      verdict6: 'correct',
      attributeKeys: ['music.performance'],
      measurementCondition: baseCondEn,
    },
    {
      observationId: 'obs-6',
      origin: 'live',
      entityId: 'ent-solaris',
      entityType: 'group',
      rep: 2,
      verdict6: 'correct',
      attributeKeys: ['music.performance'],
      measurementCondition: baseCondEn,
    },
    {
      observationId: 'obs-7',
      origin: 'live',
      entityId: 'ent-solaris',
      entityType: 'group',
      rep: 3,
      verdict6: 'outdated',
      attributeKeys: [],
      measurementCondition: baseCondEn,
    },
    {
      observationId: 'obs-8',
      origin: 'live',
      entityId: 'ent-solaris',
      entityType: 'group',
      rep: 4,
      verdict6: 'confused',
      attributeKeys: [],
      measurementCondition: baseCondEn,
    },
    // ent-aether-minor solo (미성년 개인): 다회차라도 제외돼야 함 (TC-FP-14)
    {
      observationId: 'obs-minor-1',
      origin: 'live',
      entityId: 'ent-aether-minor',
      entityType: 'solo',
      rep: 1,
      verdict6: 'correct',
      attributeKeys: ['image.bright'],
      measurementCondition: baseCondEn,
    },
    {
      observationId: 'obs-minor-2',
      origin: 'live',
      entityId: 'ent-aether-minor',
      entityType: 'solo',
      rep: 2,
      verdict6: 'correct',
      attributeKeys: ['image.bright'],
      measurementCondition: baseCondEn,
    },
    {
      observationId: 'obs-minor-3',
      origin: 'live',
      entityId: 'ent-aether-minor',
      entityType: 'solo',
      rep: 3,
      verdict6: 'correct',
      attributeKeys: ['image.bright'],
      measurementCondition: baseCondEn,
    },
  ];
}

// ── 반례 1: 가명 키(pk_*) 포함 ──
export function makeBundleWithPseudonymKey(): unknown {
  const b = makeValidDmomentIngestBundle();
  b.payload.questions.push({
    question_id: 'dm-q-bad-pk',
    text: 'Question leaked pk_a1b2c3d4e5f6g7h8 from client',
    lang: 'en',
    kind: 'official',
    entity_id: 'ent-lumiel',
    frequency: 3,
    source: 'dmoment_starpage',
  });
  b.header.payload_sha256 = fixturePayloadHash(b.payload);
  return b;
}

// ── 반례 2: R2 PII 금지 키 포함 ──
export function makeBundleWithPiiKeys(): unknown {
  const b = makeValidDmomentIngestBundle() as unknown as {
    bundle_kind: string;
    header: Record<string, unknown>;
    payload: { questions: Array<Record<string, unknown>>; perception_profiles: unknown[]; ai_fan_prior: unknown[] };
  };
  b.payload.questions.push({
    question_id: 'dm-q-bad-pii',
    text: 'Official ticket site?',
    lang: 'en',
    kind: 'official',
    entity_id: 'ent-lumiel',
    frequency: 4,
    source: 'dmoment_starpage',
    email: 'fan@example.invalid',
    user_id: 'u-1234',
    nickname: 'anonfan',
    handle: '@anon',
  });
  b.header.payload_sha256 = fixturePayloadHash(b.payload);
  return b;
}

// ── 반례 3: synthetic / replay 혼입 ──
export function makeNonLiveMixedObservations(nonLiveOrigin: 'synthetic' | 'replay'): KStarObservationInput[] {
  const obs = makeValidLiveObservations().slice(0, 3);
  obs.push({
    ...obs[0],
    observationId: `obs-${nonLiveOrigin}`,
    origin: nonLiveOrigin,
    rep: 4,
  });
  return obs;
}

// ── 반례 4: 단발 관측 및 중복 rep 복제 ──
export function makeSingleAndDuplicateRepObservations(): KStarObservationInput[] {
  const cond = {
    model: 'mock-model-beta',
    modelFamily: 'family-beta',
    language: 'en',
    promptVersion: 'fp-q-0.1',
    searchEnabled: true,
    observedAt: '2026-12-21T11:00:00+09:00',
  };
  return [
    // 단발 1회
    {
      observationId: 'obs-single-1',
      origin: 'live',
      entityId: 'ent-lumiel',
      entityType: 'group',
      rep: 1,
      verdict6: 'correct',
      attributeKeys: ['image.bright'],
      measurementCondition: cond,
    },
    // 중복 rep=1 을 3번 복제 (고유 rep 수 = 1 < 3)
    {
      observationId: 'obs-dup-1',
      origin: 'live',
      entityId: 'ent-solaris',
      entityType: 'group',
      rep: 1,
      verdict6: 'correct',
      attributeKeys: ['stage.live'],
      measurementCondition: cond,
    },
    {
      observationId: 'obs-dup-2',
      origin: 'live',
      entityId: 'ent-solaris',
      entityType: 'group',
      rep: 1,
      verdict6: 'correct',
      attributeKeys: ['stage.live'],
      measurementCondition: cond,
    },
    {
      observationId: 'obs-dup-3',
      origin: 'live',
      entityId: 'ent-solaris',
      entityType: 'group',
      rep: 1,
      verdict6: 'correct',
      attributeKeys: ['stage.live'],
      measurementCondition: cond,
    },
  ];
}

// ── 반례 5: 측정 조건 누락 ──
export function makeMissingConditionObservation(): KStarObservationInput[] {
  return [
    {
      observationId: 'obs-no-cond',
      origin: 'live',
      entityId: 'ent-lumiel',
      entityType: 'group',
      rep: 1,
      verdict6: 'correct',
      attributeKeys: [],
      measurementCondition: {
        model: '',
        modelFamily: 'family-alpha',
        language: 'en',
        promptVersion: 'fp-q-0.1',
        searchEnabled: true,
        observedAt: '2026-12-21T10:00:00+09:00',
      },
    },
  ];
}

// ── 반례 7: 순위·점유율·총점·등급·원문 금지 키 ──
export const FIXTURE_FORBIDDEN_OUTPUT_KEYS = [
  { rank: 1 },
  { ranking: 'top' },
  { sov: 0.42 },
  { share: 0.31 },
  { total_score: 95 },
  { grade: 'A' },
  { raw_text: 'Full AI response text must never leave private storage.' },
];

// ── 반례 8: 공공 측정 단위 참조 ──
export const FIXTURE_PUBLIC_UNIT_REFS = ['lg-41110', 'sz-01', 'nat-kr', 'AG-0076'];
