// lib/maps/signals/artifacts/p4-facts.ts
// P4 처방 실행물: 확인된 정본 값 정의 목록(<dl>) + Schema.org FAQPage JSON-LD 조립기 (LLM 미사용)
// 출처: docs/answerray/spec/05_PRESCRIPTION_ARTIFACTS.md §2~§3, fixtures/artifacts/p4_ok.html

import { getAnswerRayCopy } from '../copy';
import type { ArtifactLedgerFact } from './ledger-guard';

// [가설 값] 위험 가중치 4 이상 속성은 운영자 명시 승인이 없으면 자동 실행물에서 제외한다 (spec/05 §3, MAPS-INV-10)
export const ARTIFACT_MAX_RISK_WEIGHT_EXCLUSIVE = 4;

export interface BuildP4FactsInput {
  entityName: string;
  facts: readonly ArtifactLedgerFact[];
  operatorApprovedProps?: ReadonlySet<string>;
}

export interface RawP4ArtifactDraft {
  html: string;
  includedVerifiedFacts: ArtifactLedgerFact[];
  excludedHighRiskProps: string[];
}

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function buildFaqQuestionTitle(entityName: string, labelKo: string): string {
  if (
    labelKo.includes('요금') ||
    labelKo.includes('비용') ||
    labelKo.includes('가격')
  ) {
    return `${entityName}의 ${labelKo}은 얼마인가요?`;
  }
  return `${entityName}의 ${labelKo}은 어떻게 되나요?`;
}

export function buildRawP4FactsDraft(
  input: BuildP4FactsInput
): RawP4ArtifactDraft {
  const excludedHighRiskProps: string[] = [];
  const eligibleFacts: ArtifactLedgerFact[] = [];

  for (const f of input.facts) {
    const rw = f.risk_weight ?? 1;
    const isApprovedOverride = Boolean(
      input.operatorApprovedProps?.has(f.prop_key)
    );
    if (rw >= ARTIFACT_MAX_RISK_WEIGHT_EXCLUSIVE && !isApprovedOverride) {
      excludedHighRiskProps.push(f.prop_key);
      continue;
    }
    eligibleFacts.push(f);
  }

  const dlRows: string[] = [];
  const verifiedFacts: ArtifactLedgerFact[] = [];
  const faqMainEntity: Array<{
    '@type': 'Question';
    name: string;
    acceptedAnswer: { '@type': 'Answer'; text: string };
  }> = [];

  for (const f of eligibleFacts) {
    const isVerified =
      f.confirm_level === 'doc_verified' || f.confirm_level === 'owner_signed';

    if (!isVerified) {
      const placeholder = getAnswerRayCopy('artifact.placeholder', {
        label: f.label_ko,
      });
      dlRows.push(`    <dt>${escapeHtml(f.label_ko)}</dt>`);
      dlRows.push(`    <dd>${escapeHtml(placeholder)}</dd>`);
      continue;
    }

    verifiedFacts.push(f);
    const validDate = f.valid_from.slice(0, 10);
    const confirmedDate = f.confirmed_at
      ? f.confirmed_at.slice(0, 10)
      : validDate;

    dlRows.push(`    <dt>${escapeHtml(f.label_ko)}</dt>`);
    dlRows.push(
      `    <dd>${escapeHtml(f.value_raw)} <small>(${escapeHtml(validDate)}부터 · 확인일 ${escapeHtml(confirmedDate)})</small></dd>`
    );

    faqMainEntity.push({
      '@type': 'Question',
      name: buildFaqQuestionTitle(input.entityName, f.label_ko),
      acceptedAnswer: {
        '@type': 'Answer',
        text: `${f.value_raw}입니다. ${validDate}부터 적용되며, ${confirmedDate}에 확인했습니다.`,
      },
    });
  }

  const factVersionAttr = verifiedFacts
    .map((f) => escapeHtml(f.fact_version_id))
    .join(',');

  const jsonLdPayload = {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: faqMainEntity,
  };
  const jsonLdStr = JSON.stringify(jsonLdPayload).replace(/<\//g, '<\\/');

  const lines = [
    `<section data-maps-artifact="P4_html_table_jsonld" data-fact-versions="${factVersionAttr}">`,
    '  <dl>',
    ...dlRows,
    '  </dl>',
    `  <script type="application/ld+json">${jsonLdStr}</script>`,
    '</section>',
  ];

  return {
    html: lines.join('\n') + '\n',
    includedVerifiedFacts: verifiedFacts,
    excludedHighRiskProps,
  };
}
