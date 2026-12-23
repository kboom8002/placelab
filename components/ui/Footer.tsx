// components/ui/Footer.tsx
// FR-144 · FR-145: 6계층 전수 아키텍처 사이트맵 푸터 (A원칙 상업 방화벽 분리 표기)
import React from 'react';
import Link from 'next/link';
import { Bot, ShieldCheck, FileCheck2 } from 'lucide-react';

export const Footer: React.FC = () => {
  return (
    <footer className="bg-navy-950 text-slate-400 text-xs border-t border-white/10 pt-16 pb-12">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-12">
        {/* 브랜드 소개 및 핵심 공표 원칙 */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 pb-8 border-b border-white/10">
          <div className="lg:col-span-7 space-y-3">
            <div className="flex items-center gap-2.5 text-white font-bold text-base">
              <span className="w-6 h-6 rounded-lg bg-gradient-to-br from-gold-400 to-gold-600 inline-flex items-center justify-center text-navy-950 text-xs font-black">
                정
              </span>
              <span className="tracking-tight">모두의 정답노트</span>
              <span className="text-xs font-normal text-slate-400">(Jeongdap Note · kplacelab)</span>
            </div>
            <p className="text-slate-400 leading-relaxed text-xs max-w-2xl">
              AI가 우리 동네를 제대로 답하는가 — 전국 광역 16 · 기초 227개 지방자치단체와 특별구역(독립 도메인 A형 6곳)을 모집단별로 분리하여,
              생성형 AI가 공식 출처를 첫 근거로 인용하고 정확히 답하는지 측정·공표하는 민간 공익 데이터 플랫폼입니다.
            </p>
          </div>
          <div className="lg:col-span-5">
            <div className="p-3.5 rounded-xl bg-navy-900/90 border border-white/10 text-[11px] text-slate-300 leading-normal space-y-1">
              <strong className="text-gold-400 font-semibold block">
                핵심 공표 원칙 (INV-1 · INV-3 · INV-14 · INV-17)
              </strong>
              <div>• 단일 합산 점수와 서열표를 만들지 않으며, 공식 근거율과 피해 위험 건수 두 지표만 공표합니다.</div>
              <div>• 광역·기초·특별구역 모집단을 합산하지 않으며, 측정 대상 지자체에 정비·컨설팅 상품을 판매하지 않습니다(A원칙).</div>
            </div>
          </div>
        </div>

        {/* 5컬럼 전 시스템 사이트맵 */}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-8">
          {/* 1. 공익 측정 */}
          <div>
            <h4 className="text-white font-bold text-xs uppercase tracking-wider mb-3.5">
              공익 측정
            </h4>
            <ul className="space-y-2.5">
              <li><Link href="/regions" className="hover:text-gold-300 transition-colors">내 지역 찾기</Link></li>
              <li><Link href="/maps" className="hover:text-gold-300 transition-colors">공식 근거 구간 지도</Link></li>
              <li><Link href="/weekly" className="hover:text-gold-300 transition-colors">주간 질문 & 기상도</Link></li>
              <li><Link href="/culture" className="hover:text-gold-300 transition-colors">지역 문화 트랙</Link></li>
              <li><Link href="/reports" className="hover:text-gold-300 transition-colors">공개 보고서 · 안내서</Link></li>
              <li><Link href="/units" className="hover:text-gold-300 transition-colors">단위 마스터 사전</Link></li>
            </ul>
          </div>

          {/* 2. 시민 참여 · 연구 */}
          <div>
            <h4 className="text-white font-bold text-xs uppercase tracking-wider mb-3.5">
              시민 참여 · 연구
            </h4>
            <ul className="space-y-2.5">
              <li><Link href="/join" className="hover:text-gold-300 transition-colors">함께하기 허브</Link></li>
              <li><Link href="/report" className="hover:text-gold-300 transition-colors">AI 오답 신고판</Link></li>
              <li><Link href="/dashboard/reports" className="hover:text-gold-300 transition-colors">시민 제보 클러스터</Link></li>
              <li><Link href="/crew" className="hover:text-gold-300 transition-colors">시민 확인단 작업대</Link></li>
              <li><Link href="/theme-lab" className="hover:text-gold-300 transition-colors">정책테마랩</Link></li>
              <li><Link href="/selfcheck" className="hover:text-gold-300 transition-colors">표준 셀프체크</Link></li>
              <li><Link href="/equity" className="hover:text-gold-300 transition-colors">형평성 측정 (K16)</Link></li>
              <li><Link href="/labs/tech-access" className="hover:text-gold-300 transition-colors">기술 접근성 아카이브</Link></li>
            </ul>
          </div>

          {/* 3. 방법론 · 공시 */}
          <div>
            <h4 className="text-white font-bold text-xs uppercase tracking-wider mb-3.5">
              방법론 · 투명성 공시
            </h4>
            <ul className="space-y-2.5">
              <li><Link href="/method" className="hover:text-gold-300 transition-colors">측정 방법론 (v1.0)</Link></li>
              <li><Link href="/prereg" className="hover:text-gold-300 transition-colors">1차 측정 사전 등록</Link></li>
              <li>
                <Link href="/evidence" className="hover:text-gold-300 transition-colors flex items-center gap-1">
                  <FileCheck2 className="w-3.5 h-3.5 text-blue-400" />
                  증거 대장 (INV-12)
                </Link>
              </li>
              <li><Link href="/disclosure" className="hover:text-gold-300 transition-colors">이해관계 공시 (A원칙)</Link></li>
              <li><Link href="/corrections" className="hover:text-gold-300 transition-colors">판정 정정 · 반론 신청</Link></li>
              <li><Link href="/cite" className="hover:text-gold-300 transition-colors">인용 가이드</Link></li>
              <li><Link href="/press" className="hover:text-gold-300 transition-colors">보도 키트</Link></li>
              <li>
                <Link href="/bot" className="hover:text-gold-300 transition-colors inline-flex items-center gap-1">
                  <Bot className="w-3.5 h-3.5 text-blue-400" />
                  수집기 사양
                </Link>
              </li>
            </ul>
          </div>

          {/* 4. 기관 무료 포털 & 운영 */}
          <div>
            <h4 className="text-white font-bold text-xs uppercase tracking-wider mb-3.5">
              무료 포털 & 운영
            </h4>
            <ul className="space-y-2.5">
              <li><Link href="/portal" className="hover:text-gold-300 transition-colors">지자체 무료 포털</Link></li>
              <li><Link href="/ops" className="hover:text-gold-300 transition-colors">정답노트 운영 콘솔</Link></li>
              <li><Link href="/ops/maps" className="hover:text-gold-300 transition-colors">MAPS 운영 콘솔</Link></li>
              <li><Link href="/ops/service-probes" className="hover:text-gold-300 transition-colors">BSW 민간 프로브 관제</Link></li>
              <li><Link href="/measure" className="hover:text-gold-300 transition-colors">통제 측정 실행기</Link></li>
              <li><Link href="/reviewer/adjudication" className="hover:text-gold-300 transition-colors">판정 심판소</Link></li>
              <li><Link href="/login" className="hover:text-gold-300 transition-colors font-semibold text-slate-200">역할별 통합 로그인</Link></li>
            </ul>
          </div>

          {/* 5. 민간 스튜디오 · API (A원칙 분리) */}
          <div className="col-span-2 sm:col-span-1">
            <h4 className="text-indigo-300 font-bold text-xs uppercase tracking-wider mb-3.5">
              민간 스튜디오 · API (분리)
            </h4>
            <ul className="space-y-2.5">
              <li><Link href="/studio" className="hover:text-indigo-300 transition-colors">MAPS 스튜디오 & 무료 점검</Link></li>
              <li><Link href="/workspace" className="hover:text-indigo-300 transition-colors">MAPS 고객사 워크스페이스</Link></li>
              <li><Link href="/local-radar" className="hover:text-emerald-300 transition-colors">로컬레이다 공개 쇼케이스</Link></li>
              <li><Link href="/kbrandlab/local" className="hover:text-emerald-300 transition-colors">로컬레이다 대시보드</Link></li>
              <li><Link href="/kbrandlab" className="hover:text-amber-300 transition-colors">K-Brand Lab v3.0</Link></li>
              <li><Link href="/kbrandlab/v2" className="hover:text-amber-300 transition-colors">KPlaceLab 2.0 워크벤치</Link></li>
              <li><Link href="/specs/gap-service" className="hover:text-indigo-300 transition-colors">Gap-Service v1 · 정동 Tier</Link></li>
            </ul>
          </div>
        </div>

        {/* 자가 준수 및 하단 카피라이트 */}
        <div className="pt-8 border-t border-white/10 flex flex-col sm:flex-row justify-between items-center gap-4 text-[11px] text-slate-400">
          <div className="space-y-1 text-center sm:text-left">
            <p>© 2026 모두의 정답노트 (Jeongdap Note · 구 kplacelab). 모든 측정 방법론과 사전 등록 기준은 전문 공개를 원칙으로 합니다.</p>
            <p className="inline-flex flex-wrap items-center gap-3 justify-center sm:justify-start">
              <span className="inline-flex items-center gap-1 text-emerald-400">
                <ShieldCheck className="w-3.5 h-3.5" /> robots.txt 개방 & Sitemap
              </span>
              <span className="inline-flex items-center gap-1 text-emerald-400">
                <ShieldCheck className="w-3.5 h-3.5" /> 유효 JSON-LD 스키마
              </span>
              <span>문의: <span className="font-mono text-slate-300">contact@jeongdap.kr</span></span>
            </p>
          </div>
          <div className="flex items-center gap-3">
            <Link href="/robots.txt" className="hover:text-white transition-colors">robots.txt</Link>
            <span className="text-white/20">·</span>
            <Link href="/sitemap.xml" className="hover:text-white transition-colors">sitemap.xml</Link>
            <span className="text-white/20">·</span>
            <Link href="/disclosure" className="hover:text-white transition-colors">이해관계 공시</Link>
            <span className="text-white/20">·</span>
            <span className="text-slate-400 font-mono">방법론 v1.0</span>
          </div>
        </div>
      </div>
    </footer>
  );
};
