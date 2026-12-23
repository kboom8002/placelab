// lib/kplacelab2/ui-i18n.ts
// 03_OPERATIONS.md: 한국어(ko) · 영어(en) · 일본어(ja) 3개 언어 UI 리소스 및 긴 문장 레이아웃 대응

export type UiLang = 'ko' | 'en' | 'ja';

export type WorkbenchTabId =
  | 'projects'
  | 'atlas'
  | 'design'
  | 'runs'
  | 'evidence'
  | 'analysis'
  | 'publish'
  | 'remeasure';

export interface UiDictionary {
  appTitle: string;
  dataOriginBannerLiveZero: string;
  dataOriginBannerSynthetic: string;
  statusHeader: {
    studyId: string;
    revision: string;
    origin: string;
    updatedAt: string;
    owner: string;
    nextAction: string;
  };
  tabs: Record<WorkbenchTabId, string>;
  buttons: {
    createStudy: string;
    importCsv: string;
    freezePlan: string;
    enqueueRun: string;
    executeOfflineReplay: string;
    resumeFailed: string;
    cancelRun: string;
    submitRater1: string;
    submitRater2: string;
    adjudicate: string;
    sealAndExport: string;
    cloneRegion: string;
    loadDemo: string;
  };
  notices: {
    unmeasuredEmpty: string;
    sessionExpired: string;
    medicalPrivateOnly: string;
    holdWarning: string;
    keyboardHint: string;
  };
}

export const UI_I18N: Readonly<Record<UiLang, UiDictionary>> = {
  ko: {
    appTitle: 'KPlaceLab 2.0 실측·납품 운영 워크벤치',
    dataOriginBannerLiveZero: '실측 원장 연결됨 · 현재 관측 0건 (측정 전 · 시연 수치 미혼입)',
    dataOriginBannerSynthetic: '시연 전용(SYNTHETIC) · 외부 내보내기·공개·유료 납품이 차단됩니다',
    statusHeader: {
      studyId: '연구 ID',
      revision: '판본',
      origin: '데이터 원천',
      updatedAt: '갱신 시각',
      owner: '담당자',
      nextAction: '다음 행동',
    },
    tabs: {
      projects: '1. 프로젝트',
      atlas: '2. 질문 아틀라스',
      design: '3. 조사 설계',
      runs: '4. 실행',
      evidence: '5. 근거·판독',
      analysis: '6. 분석·역추적',
      publish: '7. 발행·내보내기',
      remeasure: '8. 재측정·복제',
    },
    buttons: {
      createStudy: '새 연구 생성',
      importCsv: 'CSV 질문·정본 불러오기',
      freezePlan: '조사 계획 동결 (planSHA)',
      enqueueRun: '202 실행 접수 (대기)',
      executeOfflineReplay: '오프라인 대역(Replay) 실행',
      resumeFailed: '실패 슬롯만 재개',
      cancelRun: '실행 취소 (채택 보존)',
      submitRater1: '1차 독립 판독 저장',
      submitRater2: '2차 독립 판독 저장',
      adjudicate: '중재 확정',
      sealAndExport: '스냅샷 봉인·내보내기',
      cloneRegion: '타 지역 빈 구조 복제 (HOLD)',
      loadDemo: '시연용 합성 견본 열기 (비실측)',
    },
    notices: {
      unmeasuredEmpty: '관측된 실측 데이터가 없습니다. 예시 수치로 빈 화면을 채우지 않습니다.',
      sessionExpired: '세션이 만료되었거나 권한이 없습니다. 다시 로그인해 주세요 (401/403).',
      medicalPrivateOnly: '의료기관·시술·의료진 연구는 비공개 정보 품질 검수(medical_private)만 허용됩니다.',
      holdWarning: '공표 상태 HOLD: 사전 등록·실측 완료·이중 검수·정책 승인 전까지 공개·고객 출력이 차단됩니다.',
      keyboardHint: '키보드 방향키(←/→) 및 Tab으로 8개 화면과 모든 검수 제어를 조작할 수 있습니다.',
    },
  },
  en: {
    appTitle: 'KPlaceLab 2.0 Measurement & Delivery Workbench',
    dataOriginBannerLiveZero: 'Live Ledger Connected · 0 Observed Runs (Unmeasured · Zero Demo Leakage)',
    dataOriginBannerSynthetic: 'SYNTHETIC DEMO ONLY · External export, public release, and client delivery blocked',
    statusHeader: {
      studyId: 'Study ID',
      revision: 'Revision',
      origin: 'Data Origin',
      updatedAt: 'Updated At',
      owner: 'Owner',
      nextAction: 'Next Action',
    },
    tabs: {
      projects: '1. Projects',
      atlas: '2. Question Atlas',
      design: '3. Study Design',
      runs: '4. Execution',
      evidence: '5. Evidence & Review',
      analysis: '6. Analysis & Trace',
      publish: '7. Publish & Export',
      remeasure: '8. Remeasure & Clone',
    },
    buttons: {
      createStudy: 'Create Study',
      importCsv: 'Import CSV Assets',
      freezePlan: 'Freeze Plan (planSHA)',
      enqueueRun: '202 Enqueue Run',
      executeOfflineReplay: 'Run Offline Replay',
      resumeFailed: 'Resume Failed Slots Only',
      cancelRun: 'Cancel Run (Keep Adopted)',
      submitRater1: 'Save Rater-1 Blind Verdict',
      submitRater2: 'Save Rater-2 Blind Verdict',
      adjudicate: 'Adjudicate Conflict',
      sealAndExport: 'Seal Snapshot & Export',
      cloneRegion: 'Clone Empty Region Structure (HOLD)',
      loadDemo: 'Load Synthetic Demo Fixture (Non-Live)',
    },
    notices: {
      unmeasuredEmpty: 'No live observations recorded yet. Empty cells are never backfilled with synthetic values.',
      sessionExpired: 'Session expired or insufficient role permissions. Please sign in again (401/403).',
      medicalPrivateOnly: 'Medical entities/procedures/staff are restricted exclusively to private quality audits.',
      holdWarning: 'Publication HOLD: Public and client exports stay blocked until live evidence and dual review pass.',
      keyboardHint: 'Use Arrow Left/Right and Tab keys for full keyboard-only operation across all 8 panels.',
    },
  },
  ja: {
    appTitle: 'KPlaceLab 2.0 実測・納品運用ワークベンチ',
    dataOriginBannerLiveZero: '実測台帳接続済み · 観測0件（未測定 · デモ数値混入なし）',
    dataOriginBannerSynthetic: 'デモ専用(SYNTHETIC) · 外部エクスポート・公開・顧客納品は遮断されます',
    statusHeader: {
      studyId: '研究ID',
      revision: '版数',
      origin: 'データ出所',
      updatedAt: '更新日時',
      owner: '担当者',
      nextAction: '次の操作',
    },
    tabs: {
      projects: '1. プロジェクト',
      atlas: '2. 質問アトラス',
      design: '3. 調査設計',
      runs: '4. 実行管理',
      evidence: '5. 根拠・盲検判定',
      analysis: '6. 分析・逆追跡',
      publish: '7. 発行・出力',
      remeasure: '8. 再測定・複製',
    },
    buttons: {
      createStudy: '新規研究を作成',
      importCsv: 'CSV質問・原本を読み込む',
      freezePlan: '計画を凍結 (planSHA)',
      enqueueRun: '202 実行受付 (待機)',
      executeOfflineReplay: 'オフライン代役(Replay)実行',
      resumeFailed: '失敗スロットのみ再開',
      cancelRun: '実行取消（採択分は保持）',
      submitRater1: '第1独立判定を保存',
      submitRater2: '第2独立判定を保存',
      adjudicate: '仲裁確定',
      sealAndExport: 'スナップショット封印・出力',
      cloneRegion: '他地域へ空構造を複製 (HOLD)',
      loadDemo: '合成デモ見本を読み込む（非実測）',
    },
    notices: {
      unmeasuredEmpty: '実測データはまだ0件です。空欄をデモ数値で埋めることはありません。',
      sessionExpired: 'セッション期限切れまたは権限不足です。再ログインしてください (401/403)。',
      medicalPrivateOnly: '医療機関・施術・医療従事者の調査は非公開品質検証(medical_private)のみ許可されます。',
      holdWarning: '公表ステータス HOLD：事前登録・実測完了・二重審査・承認まで公開・顧客出力は遮断されます。',
      keyboardHint: '左右矢印キーとTabキーで全8画面をキーボードのみで操作できます。',
    },
  },
};
