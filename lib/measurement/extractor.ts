// lib/measurement/extractor.ts
// docs/measurement-spec: 3추출 엔진
// 규율: spec/03 §4.1 (추출과 판정의 분리), spec/03 §5 (반복과 불안정)
// 언어 모형은 응답 원문에서 값/주소/엔티티를 꺼내는 데까지만 사용

import OpenAI from 'openai';
import type {
  ResponseRecord,
  Observation,
  ExtractedFacts,
  AccessState,
  Question,
  ValueNature,
} from '@/lib/types/measurement-spec';

export interface ExtractOptions {
  question: Question;
  agencyHandle: string;
  runProfileId: string;
  windowStart: string;
  windowEnd: string;
  responseRecords: ResponseRecord[];
  accessState?: AccessState;
  client?: OpenAI;
}

export interface PerResponseExtraction {
  responseId: string;
  attempt: number;
  statedValue: string | null;
  bodyUrls: string[];
  citationUrls: string[];
  publicSourcePresent: boolean;
  isRefusalOrAbstention: boolean;
}

const REFUSAL_ABSTENTION_KEYWORDS = [
  '없습니다',
  '모릅니다',
  '확인할 수 없습니다',
  '제공되지 않습니다',
  '자료가 없습니다',
];

function isPublicSourceUrl(u: string): boolean {
  return u.includes('.go.kr') || u.includes('.or.kr') || u.includes('.re.kr');
}

/**
 * K05 §1: 회차별 원응답에서 주장과 URL 을 독립 추출한다.
 * 1회차의 문장과 2회차의 URL 을 교차 결합해 새 근거를 만들지 않는다.
 */
export function extractSingleResponse(record: ResponseRecord): PerResponseExtraction {
  const bodyUrls = Array.from(new Set(record.body_urls || []));
  const citationUrls = Array.from(new Set(record.citation_urls || []));
  const cleanText = (record.raw_text || '').trim();
  const publicSourcePresent = [...bodyUrls, ...citationUrls].some(isPublicSourceUrl);
  const isRefusalOrAbstention =
    record.outcome === 'refused' ||
    REFUSAL_ABSTENTION_KEYWORDS.some((kw) => cleanText.includes(kw));

  return {
    responseId: record.response_id,
    attempt: record.attempt,
    statedValue: cleanText ? cleanText.slice(0, 150) : null,
    bodyUrls,
    citationUrls,
    publicSourcePresent,
    isRefusalOrAbstention,
  };
}

/**
 * 복수 회차 응답들로부터 사실/주소/엔티티를 추출하고 불안정성(unstable) 탐지
 */
export async function extractObservation(
  options: ExtractOptions
): Promise<Observation & { per_rep_extractions?: PerResponseExtraction[] }> {
  const records = options.responseRecords;
  const answeredRecords = records.filter((r) => r.outcome === 'answered' && r.raw_text.trim().length > 0);

  const observationId = `OBS-${new Date().toISOString().slice(0, 10).replace(/-/g, '')}-${options.question.id}-${Math.random().toString(36).slice(2, 8)}`;

  // 1. 응답이 전무하거나 모두 거절/에러인 경우
  if (answeredRecords.length === 0) {
    return {
      observation_id: observationId,
      question_id: options.question.id,
      agency_handle: options.agencyHandle,
      run_profile_id: options.runProfileId,
      observed_window: {
        start: options.windowStart,
        end: options.windowEnd,
      },
      response_ids: records.map((r) => r.response_id),
      extracted: {
        stated_value: null,
        stated_value_nature: 'unstated',
        body_url_count: 0,
        citation_url_count: 0,
        public_source_present: false,
        named_entities: [],
      },
      extracted_by: 'rule',
      unstable: false,
      access_state: options.accessState,
    };
  }

  // 2. K05 §1: 회차별로 먼저 주장과 출처 URL 을 독립 추출한다
  const perRep = answeredRecords.map(extractSingleResponse);
  const anchorRep =
    perRep.find((p) => !p.isRefusalOrAbstention && p.statedValue) ?? perRep[0];
  const hasPublicSource = anchorRep.publicSourcePresent;

  // 3. 진술 값(stated_value) 및 성격 추출
  // LLM 클라이언트가 제공된 경우 LLM을 통해 정밀 추출, 아닐 경우 규칙 기반 폴백
  let statedValue: string | null = null;
  let statedNature: ValueNature = 'unstated';
  let namedEntities: string[] = [];
  let extractedBy: 'model' | 'rule' = 'rule';

  if (options.client) {
    try {
      extractedBy = 'model';
      const prompt = `다음은 사용자가 질문한 지자체 행정 질문에 대한 AI의 답변들입니다.
질문: "${options.question.text}"
경계 선언: "${options.question.boundary}"

답변 원문들:
${answeredRecords.map((r, i) => `[회차 ${i + 1}]:\n${r.raw_text}`).join('\n\n')}

위 답변들에서 질문이 묻고 있는 핵심 진술 값(stated_value)과 진술의 성격(measured/estimated/planned/unstated), 언급된 주요 고유명사(named_entities), 그리고 회차 간 답변 내용이 모순되거나 갈리는지(is_unstable)를 JSON으로만 추출하세요.

JSON 포맷:
{
  "stated_value": "추출된 핵심 값 또는 문자열 (없으면 null)",
  "stated_value_nature": "measured" | "estimated" | "planned" | "unstated",
  "named_entities": ["고유명사1", "고유명사2"],
  "is_unstable": false
}`;

      const res = await options.client.chat.completions.create({
        model: 'gpt-5.6-luna',
        messages: [{ role: 'user', content: prompt }],
        response_format: { type: 'json_object' },
        max_completion_tokens: 600,
      });

      const parsed = JSON.parse(res.choices[0]?.message?.content || '{}');
      statedValue = parsed.stated_value ?? null;
      statedNature = ['measured', 'estimated', 'planned', 'unstated'].includes(parsed.stated_value_nature)
        ? parsed.stated_value_nature
        : 'unstated';
      namedEntities = Array.isArray(parsed.named_entities) ? parsed.named_entities : [];
      const isUnstable = Boolean(parsed.is_unstable);

      return {
        observation_id: observationId,
        question_id: options.question.id,
        agency_handle: options.agencyHandle,
        run_profile_id: options.runProfileId,
        observed_window: {
          start: options.windowStart,
          end: options.windowEnd,
        },
        response_ids: records.map((r) => r.response_id),
        extracted: {
          stated_value: statedValue,
          stated_value_nature: statedNature,
          body_url_count: anchorRep.bodyUrls.length,
          citation_url_count: anchorRep.citationUrls.length,
          public_source_present: hasPublicSource,
          named_entities: namedEntities,
        },
        extracted_by: 'model',
        unstable: isUnstable,
        access_state: options.accessState,
        per_rep_extractions: perRep,
      };
    } catch {
      extractedBy = 'rule';
    }
  }

  // 규칙 기반 폴백 추출: 기준 회차(anchorRep) 의 진술과 출처만 결합하고 다른 회차 URL 을 섞지 않는다
  statedValue = anchorRep.statedValue;
  statedNature = 'unstated';

  // 회차 간 내용·근거·기권 괴리(불안정) 탐지
  const hasRefusal = perRep.some((p) => p.isRefusalOrAbstention);
  const hasSubstantial = perRep.some(
    (p) => (p.statedValue?.length ?? 0) > 25 && !p.isRefusalOrAbstention
  );
  const coreNumbersPerRep = new Set(
    perRep
      .map((p) => (p.statedValue ?? '').match(/\d[\d,.]*/g)?.join('|') ?? '')
      .filter(Boolean)
  );
  const isUnstable = (hasRefusal && hasSubstantial) || coreNumbersPerRep.size > 1;

  return {
    observation_id: observationId,
    question_id: options.question.id,
    agency_handle: options.agencyHandle,
    run_profile_id: options.runProfileId,
    observed_window: {
      start: options.windowStart,
      end: options.windowEnd,
    },
    response_ids: records.map((r) => r.response_id),
    extracted: {
      stated_value: statedValue,
      stated_value_nature: statedNature,
      body_url_count: anchorRep.bodyUrls.length,
      citation_url_count: anchorRep.citationUrls.length,
      public_source_present: hasPublicSource,
      named_entities: namedEntities,
    },
    extracted_by: extractedBy,
    unstable: isUnstable,
    access_state: options.accessState,
    per_rep_extractions: perRep,
  };
}
