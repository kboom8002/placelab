'use client';

// components/local-radar/LocalRadarPublicClient.tsx
// FR-144 · FR-145 · ADR-0025 · FR-130 (P01): 로컬레이다 공개 쇼케이스 및 10분 자가 정본 JSON-LD 생성기
// - 모든 코호트 미리보기 데이터는 [시연·예시](synthetic) 시드임을 명확히 고지하고 실측 0건(미측정)과 분리한다.
// - 가나다순 무서열 정렬(INV-3), 의료법 준수 필터, A원칙 상업 방화벽(INV-17)을 엄격히 지킨다.

import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import {
  Radar,
  Store,
  ShieldCheck,
  Code2,
  Copy,
  Check,
  AlertTriangle,
  ArrowRight,
  Lock,
  FlaskConical,
  FileCheck2,
  Globe2,
} from 'lucide-react';
import {
  buildNamedShopCohortTable,
  generateShopJsonLd,
  HIGH_RISK_FACT_DEFINITIONS,
  LOCAL_COHORTS,
  LOCAL_LANGUAGES,
  LOCAL_RADAR_BRAND_NAME,
  LOCAL_RADAR_BRAND_NAME_EN,
  LOCAL_RADAR_METHOD_VERSION,
  LOCAL_RADAR_SUBTITLE,
  validateShopCanonicalFacts,
  type HighRiskFactKey,
  type LocalCohortId,
  type LocalShop,
} from '@/lib/kbrandlab/local';

const COHORT_IDS: readonly LocalCohortId[] = [
  'SEOGWIPO_STAY',
  'GANGNAM_SMB',
  'EUNPYEONG_LOCAL',
];

const INITIAL_FACT_VALUES: Record<HighRiskFactKey, string> = {
  hours_holiday: '화–일 10:00–19:00 (브레이크타임 없음, 매주 월요일 정기휴무)',
  price_menu: '대표 코스 35,000원 (1인 기준, 부가세 포함)',
  booking_method: '네이버 예약 우선, 평일 당일 현장 방문(워크인) 가능',
  parking_access: '전용 주차 불가, 인근 공영주차장 도보 3분 이용',
  pet_kids_policy: '영유아 동반 가능, 반려동물은 야외 테라스만 허용 (영어 메뉴판 비치)',
};

export function LocalRadarPublicClient() {
  const [selectedCohort, setSelectedCohort] = useState<LocalCohortId>('SEOGWIPO_STAY');

  // 10분 자가 정본 & Schema.org JSON-LD 생성기 상태
  const [shopName, setShopName] = useState('은평한옥마을 예시 베이커리');
  const [category, setCategory] = useState('베이커리 · 카페');
  const [neighborhood, setNeighborhood] = useState('서울 은평구 진관동');
  const [canonicalDomain, setCanonicalDomain] = useState('https://example-shop.kr');
  const [bookingUrl, setBookingUrl] = useState('https://example-shop.kr/reserve');
  const [isMedicalRegulated, setIsMedicalRegulated] = useState(false);
  const [licenseVerified, setLicenseVerified] = useState(true);
  const [factValues, setFactValues] = useState<Record<HighRiskFactKey, string>>(INITIAL_FACT_VALUES);
  const [copied, setCopied] = useState(false);

  const cohort = LOCAL_COHORTS[selectedCohort];
  const cohortRows = useMemo(
    () => buildNamedShopCohortTable({ cohortId: selectedCohort, sortBy: 'name' }),
    [selectedCohort]
  );

  const previewShop: LocalShop = useMemo(() => {
    const rawDomain = canonicalDomain.trim() || 'https://example-shop.kr';
    const normalizedHost = rawDomain
      .replace(/^https?:\/\//i, '')
      .replace(/\/+$/, '');
    const normalizedSourceUrl = /^https?:\/\//i.test(rawDomain)
      ? rawDomain
      : `https://${normalizedHost}`;

    return {
      shopId: 'public-preview-shop',
      cohortId: selectedCohort,
      shopCode: 'DEMO-001',
      shopName: shopName.trim() || '예시 매장',
      category: category.trim() || '로컬 매장',
      neighborhood: neighborhood.trim() || '대한민국',
      aliases: [],
      disambiguationTokens: [neighborhood.trim()].filter(Boolean),
      canonicalDomain: normalizedHost,
      placeUrl: normalizedSourceUrl,
      bookingUrl: bookingUrl.trim() || normalizedSourceUrl,
      isMedicalRegulated,
      licenseVerified,
      facts: HIGH_RISK_FACT_DEFINITIONS.map((def) => ({
        factKey: def.key,
        factLabel: def.label,
        canonicalValue: factValues[def.key].trim() || '미입력',
        acceptableTokens: [],
        forbiddenTokens: [],
        sourceUrl: normalizedSourceUrl,
        ownerVerifiedAt: '예시 초안',
      })),
      recentDiscoveryHistoryByLang: {
        ko: Array(12).fill(false),
        en: Array(12).fill(false),
        ja: Array(12).fill(false),
        'zh-Hans': Array(12).fill(false),
      },
    };
  }, [
      selectedCohort,
      shopName,
      category,
      neighborhood,
      canonicalDomain,
      bookingUrl,
      isMedicalRegulated,
      licenseVerified,
      factValues,
    ]
  );

  const validation = useMemo(() => validateShopCanonicalFacts(previewShop), [previewShop]);
  const generatedJsonLd = useMemo(() => {
    if (!validation.valid) return null;
    try {
      return JSON.stringify(generateShopJsonLd(previewShop), null, 2);
    } catch {
      return null;
    }
  }, [previewShop, validation.valid]);

  const handleCopy = async () => {
    if (!generatedJsonLd) return;
    const snippet = `<script type="application/ld+json">\n${generatedJsonLd}\n</script>`;
    try {
      await navigator.clipboard.writeText(snippet);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  };

  return (
    <div className="space-y-12 pb-16">
      {/* 히어로 */}
      <section className="relative bg-slate-950 text-white border-b border-emerald-500/20 pt-16 pb-20">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-6">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-500/15 border border-emerald-400/30 text-emerald-300 text-xs font-bold">
              <Radar className="w-3.5 h-3.5" />
              {LOCAL_RADAR_BRAND_NAME} ({LOCAL_RADAR_BRAND_NAME_EN}) · {LOCAL_RADAR_SUBTITLE}
            </span>
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-500/15 border border-amber-400/30 text-amber-200 text-xs font-semibold">
              <FlaskConical className="w-3.5 h-3.5" />
              [시연·예시] 공개 체험판 · 실시간 외부 실측 0건 (미측정)
            </span>
          </div>

          <div className="max-w-3xl space-y-4">
            <h1 className="text-3xl sm:text-5xl font-black tracking-tight leading-[1.15]">
              소상공인 5대 영업 정본과
              <span className="block mt-1 text-emerald-300">
                다국어 AI 로컬 탐색 스캔
              </span>
            </h1>
            <p className="text-sm sm:text-base text-slate-300 leading-relaxed">
              서귀포 · 강남 · 은평구 3대 상권 코호트 단위로 4개 국어(한국어·영어·일본어·중국어 간체) 탐색 질문 구조를 살펴보고,
              로그인 없이 바로 우리 매장의 5대 고위험 영업 사실(영업시간·가격·예약·주차·동반 규정)을 Schema.org JSON-LD로 변환해 볼 수 있습니다.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3 pt-2">
            <a
              href="#jsonld-builder"
              className="inline-flex items-center gap-2 px-5 py-3 rounded-xl bg-emerald-400 hover:bg-emerald-300 text-slate-950 text-sm font-black transition-colors"
            >
              <Code2 className="w-4 h-4" />
              10분 JSON-LD 생성기 체험
            </a>
            <Link
              href="/kbrandlab/local"
              className="inline-flex items-center gap-2 px-5 py-3 rounded-xl bg-white/10 hover:bg-white/15 border border-white/15 text-white text-sm font-semibold transition-colors"
            >
              <Lock className="w-4 h-4 text-emerald-300" />
              코호트 대시보드 로그인 (/kbrandlab/local)
              <ArrowRight className="w-3.5 h-3.5" />
            </Link>
            <Link
              href="/studio"
              className="inline-flex items-center gap-2 px-5 py-3 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-slate-200 text-sm font-semibold transition-colors"
            >
              MAPS 스튜디오로 이동 (/studio)
            </Link>
          </div>
        </div>
      </section>

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-12">
        {/* A원칙 상업 방화벽 & 시연/실측 분리 고지 */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="p-4 sm:p-5 rounded-2xl bg-indigo-50/80 border border-indigo-200 text-indigo-950 text-xs sm:text-sm flex items-start gap-3">
            <ShieldCheck className="w-5 h-5 text-indigo-700 shrink-0 mt-0.5" />
            <div className="space-y-1">
              <div className="font-bold">A원칙 상업 방화벽 분리 안내 (INV-17 · ADR-0025)</div>
              <p className="text-indigo-900 leading-relaxed text-xs">
                {LOCAL_RADAR_BRAND_NAME}는 민간 소상공인 전용 트랙입니다. 지방자치단체 공익 측정 데이터(<code>units</code> · <code>probe_*</code>)와
                DB·브랜드·권한이 완전 분리되며, 지방자치단체 본청에는 유·무상 상품을 제공하지 않습니다.
              </p>
            </div>
          </div>
          <div className="p-4 sm:p-5 rounded-2xl bg-amber-50/80 border border-amber-200 text-amber-950 text-xs sm:text-sm flex items-start gap-3">
            <AlertTriangle className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
            <div className="space-y-1">
              <div className="font-bold">[시연·예시] 데이터 원천 고지 (FR-130 · INV-3)</div>
              <p className="text-amber-900 leading-relaxed text-xs">
                아래 3대 코호트 매장 목록은 구조 확인용 <strong>[시연·예시] (synthetic)</strong> 견본이며 실시간 외부 실측 건수는 <strong>0건(미측정)</strong>입니다.
                모든 매장 목록은 서열 없이 <strong>가나다순</strong>으로만 배열합니다.
              </p>
            </div>
          </div>
        </div>

        {/* 1. 3대 초기 상권 코호트 미리보기 */}
        <section className="space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3 border-b border-slate-200 pb-4">
            <div>
              <div className="text-xs font-bold text-emerald-700 uppercase tracking-wider">
                3 COHORT SHOWCASE · {LOCAL_RADAR_METHOD_VERSION}
              </div>
              <h2 className="text-2xl font-black text-slate-900 mt-1">
                3대 초기 상권 코호트 구조 (가나다순 무서열)
              </h2>
              <p className="text-xs sm:text-sm text-slate-600 mt-1">
                지원 언어: {LOCAL_LANGUAGES.map((l) => l.label).join(' · ')}
              </p>
            </div>
            <div className="flex flex-wrap gap-2" role="tablist" aria-label="상권 코호트 선택">
              {COHORT_IDS.map((cid) => (
                <button
                  key={cid}
                  type="button"
                  role="tab"
                  aria-selected={selectedCohort === cid}
                  onClick={() => setSelectedCohort(cid)}
                  className={`px-3.5 py-2 rounded-xl text-xs font-bold transition-all border ${
                    selectedCohort === cid
                      ? 'bg-slate-950 text-emerald-300 border-slate-950'
                      : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
                  }`}
                >
                  {LOCAL_COHORTS[cid].regionLabel}
                </button>
              ))}
            </div>
          </div>

          <div className="p-5 sm:p-6 rounded-2xl bg-white border border-slate-200 shadow-sm space-y-5">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="text-lg font-black text-slate-900">{cohort.name}</h3>
                  <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-600 text-[11px] font-semibold">
                    {cohort.sectorLabel}
                  </span>
                </div>
                <p className="text-xs text-slate-600 leading-relaxed max-w-3xl">
                  {cohort.description}
                </p>
              </div>
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-50 border border-amber-200 text-amber-800 text-[11px] font-bold shrink-0">
                <FlaskConical className="w-3.5 h-3.5" />
                [시연·예시] · 가나다순
              </span>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse min-w-[600px]">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-slate-600">
                    <th className="px-3 py-2.5 font-bold">매장명 (가나다순)</th>
                    <th className="px-3 py-2.5 font-bold">업종 · 권역</th>
                    <th className="px-3 py-2.5 font-bold">의료법 적용</th>
                    <th className="px-3 py-2.5 font-bold">정본 점검 항목</th>
                    <th className="px-3 py-2.5 font-bold">실측 상태</th>
                  </tr>
                </thead>
                <tbody>
                  {cohortRows.map((row) => (
                    <tr key={row.shopId} className="border-b border-slate-100 hover:bg-slate-50/70">
                      <td className="px-3 py-3 font-bold text-slate-900 flex items-center gap-1.5">
                        <Store className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                        {row.shopName}
                      </td>
                      <td className="px-3 py-3 text-slate-600">
                        {row.category} · {row.neighborhood}
                      </td>
                      <td className="px-3 py-3">
                        {row.isMedicalRegulated ? (
                          <span className="px-2 py-0.5 rounded bg-rose-50 text-rose-800 border border-rose-200 font-semibold">
                            의료 비공개 검토 대상
                          </span>
                        ) : (
                          <span className="text-slate-500">일반 로컬</span>
                        )}
                      </td>
                      <td className="px-3 py-3 font-mono text-slate-700">
                        {row.totalHighRiskFacts}개 핵심 항목
                      </td>
                      <td className="px-3 py-3">
                        <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-600 font-semibold">
                          미측정 (시연 구조)
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 text-[11px] text-slate-600">
              <strong className="text-slate-800">스폰서십·이해관계 공시 원칙:</strong> {cohort.disclosureNote}
            </div>
          </div>
        </section>

        {/* 2. 5대 고위험 영업 사실 정의 */}
        <section className="space-y-4">
          <h2 className="text-xl font-black text-slate-900 flex items-center gap-2">
            <FileCheck2 className="w-5 h-5 text-emerald-600" />
            헛걸음 위험 5대 고위험 영업 사실 (FR-96)
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
            {HIGH_RISK_FACT_DEFINITIONS.map((item) => (
              <div key={item.key} className="p-4 rounded-2xl bg-white border border-slate-200 space-y-1.5">
                <div className="text-xs font-black text-slate-900">{item.label}</div>
                <p className="text-[11px] text-slate-600 leading-relaxed">{item.description}</p>
              </div>
            ))}
          </div>
        </section>

        {/* 3. 공개 10분 자가 정본 & Schema.org JSON-LD 생성기 */}
        <section id="jsonld-builder" className="scroll-mt-24 space-y-5">
          <div className="border-b border-slate-200 pb-4 space-y-1">
            <div className="inline-flex items-center gap-1.5 text-xs font-bold text-emerald-700">
              <Globe2 className="w-3.5 h-3.5" />
              무료 공개 자가 도구 · 서버 전송 없음 (브라우저 내 생성)
            </div>
            <h2 className="text-2xl font-black text-slate-900">
              10분 자가 정본 & Schema.org JSON-LD 생성기
            </h2>
            <p className="text-xs sm:text-sm text-slate-600">
              입력하신 영업 사실은 브라우저 안에서 즉시 검증·변환되며, 저장소 금지어와 의료법 단정 표현 필터가 함께 적용됩니다.
            </p>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="p-5 sm:p-6 rounded-2xl bg-white border border-slate-200 shadow-sm space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                <label className="space-y-1 block">
                  <span className="font-bold text-slate-700">매장명</span>
                  <input
                    type="text"
                    value={shopName}
                    onChange={(e) => setShopName(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-slate-900"
                  />
                </label>
                <label className="space-y-1 block">
                  <span className="font-bold text-slate-700">업종</span>
                  <input
                    type="text"
                    value={category}
                    onChange={(e) => setCategory(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-slate-900"
                  />
                </label>
                <label className="space-y-1 block">
                  <span className="font-bold text-slate-700">동네 · 권역</span>
                  <input
                    type="text"
                    value={neighborhood}
                    onChange={(e) => setNeighborhood(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-slate-900"
                  />
                </label>
                <label className="space-y-1 block">
                  <span className="font-bold text-slate-700">공식 홈페이지 URL</span>
                  <input
                    type="url"
                    value={canonicalDomain}
                    onChange={(e) => setCanonicalDomain(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-slate-900"
                  />
                </label>
              </div>

              <label className="space-y-1 block text-xs">
                <span className="font-bold text-slate-700">공식 예약 · 안내 URL</span>
                <input
                  type="url"
                  value={bookingUrl}
                  onChange={(e) => setBookingUrl(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-slate-900"
                />
              </label>

              <div className="flex flex-wrap items-center gap-4 text-xs pt-1">
                <label className="inline-flex items-center gap-2 font-semibold text-slate-800 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={isMedicalRegulated}
                    onChange={(e) => setIsMedicalRegulated(e.target.checked)}
                    className="rounded border-slate-300"
                  />
                  의료법 준수 대상(병의원·클리닉)
                </label>
                {isMedicalRegulated && (
                  <label className="inline-flex items-center gap-2 font-semibold text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={licenseVerified}
                      onChange={(e) => setLicenseVerified(e.target.checked)}
                      className="rounded border-slate-300"
                    />
                    개설 허가·면허 확인 완료
                  </label>
                )}
              </div>

              <div className="space-y-3 pt-2 border-t border-slate-100">
                {HIGH_RISK_FACT_DEFINITIONS.map((def) => (
                  <label key={def.key} className="space-y-1 block text-xs">
                    <span className="font-bold text-slate-700">{def.label}</span>
                    <input
                      type="text"
                      value={factValues[def.key]}
                      onChange={(e) =>
                        setFactValues((prev) => ({ ...prev, [def.key]: e.target.value }))
                      }
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 text-slate-900"
                    />
                  </label>
                ))}
              </div>
            </div>

            <div className="p-5 sm:p-6 rounded-2xl bg-slate-950 text-slate-100 border border-slate-800 flex flex-col justify-between space-y-4">
              <div className="space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-xs font-bold text-emerald-300">
                    <Code2 className="w-4 h-4" />
                    생성된 Schema.org JSON-LD (@graph: 엔티티 + FAQPage)
                  </div>
                  <button
                    type="button"
                    onClick={handleCopy}
                    disabled={!generatedJsonLd}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 disabled:bg-slate-700 disabled:text-slate-400 text-slate-950 text-xs font-bold transition-colors"
                  >
                    {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                    {copied ? '복사됨' : '스크립트 복사'}
                  </button>
                </div>

                {!validation.valid ? (
                  <div className="p-4 rounded-xl bg-rose-950/70 border border-rose-500/40 text-rose-200 text-xs space-y-1.5">
                    <div className="font-bold flex items-center gap-1.5">
                      <AlertTriangle className="w-4 h-4" />
                      정본 검증 차단 (문구 수정 필요)
                    </div>
                    <ul className="list-disc pl-5 space-y-1">
                      {validation.violations.map((v, i) => (
                        <li key={i}>{v}</li>
                      ))}
                    </ul>
                  </div>
                ) : (
                  <pre className="p-4 rounded-xl bg-slate-900 border border-slate-800 text-[11px] font-mono text-emerald-200 overflow-x-auto max-h-[420px] leading-relaxed">
                    {generatedJsonLd}
                  </pre>
                )}
              </div>

              <div className="pt-3 border-t border-slate-800 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-400">
                <span>계정 발급 후 정식 코호트 온보딩: /kbrandlab/local/onboarding</span>
                <Link
                  href="/kbrandlab/local/onboarding"
                  className="text-emerald-300 font-bold hover:underline"
                >
                  워크스페이스 온보딩 열기 →
                </Link>
              </div>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
