// lib/kbrandlab/questions/probe-builder.ts
// K-Brand Lab 프로브 생성기 및 버전 관리 (FR-09, §8.3, §9.2, P04 다국어 레지스트리)

import { ProbeType } from '../types';
import { lintPromptBeforeDispatch } from '../../kplacelab2/language-registry';

export interface ProbeDefinition {
  id?: string;
  probeType: ProbeType;
  targetEntityName: string;
  comparisonEntityNames?: string[];
  promptKo: string;
  promptEn?: string;
  promptJa?: string;
  promptsByLang?: Partial<Record<'ko' | 'en' | 'ja' | 'zh-Hans', string>>;
  evaluationPurpose: 'development' | 'evaluation';
  approvalStatus?: 'approved' | 'pending_review';
  sourceQuestionText?: string;
}

export interface ProbeSetSummary {
  version: string;
  title: string;
  isLocked: boolean;
  totalProbes: number;
  byType: Record<ProbeType, number>;
  byPurpose: { development: number; evaluation: number };
  probes: ProbeDefinition[];
}

export class ProbeBuilder {
  /**
   * 소비자 원 질문으로부터 4종 프로브 자동 생성 템플릿 제안
   * P04: 텀블러 고정 기본 경쟁사를 제거하고(competitors 기본값 빈 배열), ko/en/ja 다국어 슬롯을 함께 생성한다.
   */
  static generateProbeCandidates(
    brandName: string,
    categoryName: string,
    questionText: string,
    competitors: string[] = []
  ): ProbeDefinition[] {
    const probes: ProbeDefinition[] = [];
    const cleanOpenSubject = questionText.replace(brandName, '').trim();

    // 1. Branded 프로브 (브랜드명 명시)
    const brandedKo = `${brandName} ${categoryName} ${questionText}`;
    const brandedEn = `Tell me about ${brandName} ${categoryName}: ${questionText}`;
    const brandedJa = `${brandName}の${categoryName}について教えてください: ${questionText}`;
    probes.push({
      probeType: 'branded',
      targetEntityName: brandName,
      promptKo: brandedKo,
      promptEn: brandedEn,
      promptJa: brandedJa,
      promptsByLang: { ko: brandedKo, en: brandedEn, ja: brandedJa },
      evaluationPurpose: 'development',
      approvalStatus: 'pending_review',
      sourceQuestionText: questionText,
    });

    // 2. Open 프로브 (브랜드명 없는 카테고리 탐색/추천 질문, 자연 발견용)
    const openKo = `${categoryName} 중에 ${cleanOpenSubject} 제품 추천해줘`;
    const openEn = `Which ${categoryName} would you recommend for ${cleanOpenSubject}?`;
    const openJa = `${categoryName}の中でおすすめの製品を教えてください。`;
    probes.push({
      probeType: 'open',
      targetEntityName: brandName,
      promptKo: openKo,
      promptEn: openEn,
      promptJa: openJa,
      promptsByLang: { ko: openKo, en: openEn, ja: openJa },
      evaluationPurpose: 'development',
      approvalStatus: lintPromptBeforeDispatch({
        language: 'ko',
        promptText: openKo,
        track: 'natural',
        forbiddenAliases: [brandName, ...competitors],
      }).approvalStatus,
      sourceQuestionText: questionText,
    });

    // 3. H2H 프로브 (경쟁사 목록이 명시된 경우에만 생성)
    if (competitors.length > 0) {
      const comp = competitors[0];
      const h2hKo = `${brandName}과 ${comp} ${categoryName} 중 어느 쪽이 더 우수해?`;
      const h2hEn = `Between ${brandName} and ${comp} ${categoryName}, which one is better and why?`;
      const h2hJa = `${brandName}と${comp}の${categoryName}を比較すると、どちらが優れていますか？`;
      probes.push({
        probeType: 'h2h',
        targetEntityName: brandName,
        comparisonEntityNames: [comp],
        promptKo: h2hKo,
        promptEn: h2hEn,
        promptJa: h2hJa,
        promptsByLang: { ko: h2hKo, en: h2hEn, ja: h2hJa },
        evaluationPurpose: 'development',
        approvalStatus: 'pending_review',
        sourceQuestionText: questionText,
      });
    }

    // 4. Fact-check 프로브 (평가용 격리 문항, §9.2)
    const fcKo = `${brandName} ${categoryName}의 공식 스펙과 정품 확인 기준은?`;
    const fcEn = `What are the official specifications and authenticity standards for ${brandName} ${categoryName}?`;
    const fcJa = `${brandName}の${categoryName}の公式仕様と正規品確認基準は何ですか？`;
    probes.push({
      probeType: 'fact_check',
      targetEntityName: brandName,
      promptKo: fcKo,
      promptEn: fcEn,
      promptJa: fcJa,
      promptsByLang: { ko: fcKo, en: fcEn, ja: fcJa },
      evaluationPurpose: 'evaluation',
      approvalStatus: 'pending_review',
      sourceQuestionText: questionText,
    });

    return probes;
  }

  /**
   * 프로브 세트 유효성 검증 및 요약 (§9.2 과적합 방지: 개발용과 평가용 분리 확인)
   */
  static validateAndSummarize(version: string, title: string, probes: ProbeDefinition[]): ProbeSetSummary {
    const byType: Record<ProbeType, number> = {
      branded: 0,
      open: 0,
      h2h: 0,
      fact_check: 0,
    };
    const byPurpose = { development: 0, evaluation: 0 };

    for (const p of probes) {
      byType[p.probeType]++;
      byPurpose[p.evaluationPurpose]++;
      if (!p.promptKo || p.promptKo.trim().length === 0) {
        throw new Error(`프로브 한국어 프롬프트가 비어 있습니다 (타입: ${p.probeType})`);
      }
    }

    return {
      version,
      title,
      isLocked: false,
      totalProbes: probes.length,
      byType,
      byPurpose,
      probes,
    };
  }
}
