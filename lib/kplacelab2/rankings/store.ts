// lib/kplacelab2/rankings/store.ts
// KRWP01 저장소 추상화 (인메모리 + Supabase kr_* 테이블)

import { createAdminClient } from '@/lib/supabase/server';
import type {
  AiPerceptionProfileRecordV11,
  ApprovalTokenUseRecord,
  CalculatedChartRecord,
  DiagnosticPilotSlot,
  FreezeConflictRecord,
  Gate0DecisionTableRecord,
  KaiRankingKind,
  NewcomerStudyRecord,
  OpsEventV11Record,
  PlaceConflictFlagRecord,
  PlannedRankingSlot,
  PrenoticeRecord,
  PublicInputsManifest,
  QuestionBankCutoverConfig,
  RankingCorrectionRecord,
  RankingParcelSetRecord,
  RejectedDeliveryRecord,
  StabilityReportRecord,
  StoredOpsEventRecord,
} from './types';

export interface RankingLedgerStore {
  getParcelSet(parcelSetId: string, revision: number): Promise<RankingParcelSetRecord | null>;
  saveParcelSet(record: RankingParcelSetRecord): Promise<void>;
  recordFreezeConflict(conflict: FreezeConflictRecord): Promise<void>;
  listFreezeConflicts(): Promise<FreezeConflictRecord[]>;
  recordRejection(rejection: RejectedDeliveryRecord): Promise<void>;
  listRejections(): Promise<RejectedDeliveryRecord[]>;
  savePlannedSlots(slots: readonly PlannedRankingSlot[]): Promise<void>;
  listPlannedSlots(parcelSetId: string, revision: number): Promise<PlannedRankingSlot[]>;
  savePublicInputManifest(manifest: PublicInputsManifest): Promise<void>;
  getPublicInputManifest(
    cycleId: string,
    parcelSetId: string,
    revision: number
  ): Promise<PublicInputsManifest | null>;
  saveChartCalculation(record: CalculatedChartRecord): Promise<void>;
  getLatestChartCalculation(
    rankingKind: KaiRankingKind,
    cycleId: string,
    chartId?: string
  ): Promise<CalculatedChartRecord | null>;
  saveStabilityReport(report: StabilityReportRecord): Promise<void>;
  listStabilityReports(cycleId?: string): Promise<StabilityReportRecord[]>;
  saveOpsEvent(event: OpsEventV11Record, status?: 'open' | 'closed'): Promise<void>;
  listOpenOpsEvents(): Promise<StoredOpsEventRecord[]>;
  hasApprovalTokenBeenUsed(tokenId: string): Promise<boolean>;
  recordApprovalTokenUse(use: ApprovalTokenUseRecord): Promise<void>;
  savePrenotice(record: PrenoticeRecord): Promise<void>;
  listPrenotices(cycleId: string, chartId?: string): Promise<PrenoticeRecord[]>;
  saveCorrection(record: RankingCorrectionRecord): Promise<void>;
  getCorrection(correctionId: string): Promise<RankingCorrectionRecord | null>;
  listCorrections(rankingKind?: KaiRankingKind): Promise<RankingCorrectionRecord[]>;
  savePlaceConflictFlag(flag: PlaceConflictFlagRecord): Promise<void>;
  getPlaceConflictFlag(placeId: string, budgetYear: number): Promise<PlaceConflictFlagRecord | null>;
  saveDiagnosticSlots(slots: readonly DiagnosticPilotSlot[]): Promise<void>;
  listDiagnosticSlots(diagnosticSetId?: string): Promise<DiagnosticPilotSlot[]>;
  saveGate0Table(table: Gate0DecisionTableRecord): Promise<void>;
  getLatestGate0Table(cycleId: string): Promise<Gate0DecisionTableRecord | null>;
  saveNewcomerStudy(study: NewcomerStudyRecord): Promise<void>;
  listNewcomerStudies(): Promise<NewcomerStudyRecord[]>;
  saveAiPerceptionProfile(record: AiPerceptionProfileRecordV11): Promise<void>;
  listAiPerceptionProfiles(rankingKind?: KaiRankingKind): Promise<AiPerceptionProfileRecordV11[]>;
  getQuestionBankCutover(): Promise<QuestionBankCutoverConfig | null>;
  saveQuestionBankCutover(config: QuestionBankCutoverConfig): Promise<void>;
}

export function createInMemoryRankingStore(): RankingLedgerStore {
  const parcelSets = new Map<string, RankingParcelSetRecord>();
  const conflicts: FreezeConflictRecord[] = [];
  const rejections: RejectedDeliveryRecord[] = [];
  const plannedSlots = new Map<string, PlannedRankingSlot>();
  const manifests = new Map<string, PublicInputsManifest>();
  const chartCalculations: CalculatedChartRecord[] = [];
  const stabilityReports: StabilityReportRecord[] = [];
  const opsEvents = new Map<string, StoredOpsEventRecord>();
  const approvalUses = new Map<string, ApprovalTokenUseRecord>();
  const prenotices = new Map<string, PrenoticeRecord>();
  const krCorrections = new Map<string, RankingCorrectionRecord>();
  const placeFlags = new Map<string, PlaceConflictFlagRecord>();
  const diagnosticSlots = new Map<string, DiagnosticPilotSlot>();
  const gate0Tables: Gate0DecisionTableRecord[] = [];
  const newcomerStudies = new Map<string, NewcomerStudyRecord>();
  const aiPerceptionProfiles = new Map<string, AiPerceptionProfileRecordV11>();
  let cutoverConfig: QuestionBankCutoverConfig | null = null;

  return {
    async getParcelSet(parcelSetId, revision) {
      return structuredClone(parcelSets.get(`${parcelSetId}::${revision}`) ?? null);
    },
    async saveParcelSet(record) {
      parcelSets.set(
        `${record.payload.parcel_set_id}::${record.payload.revision}`,
        structuredClone(record)
      );
    },
    async recordFreezeConflict(conflict) {
      conflicts.push(structuredClone(conflict));
    },
    async listFreezeConflicts() {
      return structuredClone(conflicts);
    },
    async recordRejection(rejection) {
      rejections.push(structuredClone(rejection));
    },
    async listRejections() {
      return structuredClone(rejections);
    },
    async savePlannedSlots(slots) {
      for (const s of slots) {
        plannedSlots.set(s.slotId, structuredClone(s));
      }
    },
    async listPlannedSlots(parcelSetId, revision) {
      return Array.from(plannedSlots.values())
        .filter((s) => s.parcelSetId === parcelSetId && s.revision === revision)
        .map((s) => structuredClone(s));
    },
    async savePublicInputManifest(manifest) {
      manifests.set(
        `${manifest.cycleId}::${manifest.parcelSetId}::${manifest.revision}`,
        structuredClone(manifest)
      );
    },
    async getPublicInputManifest(cycleId, parcelSetId, revision) {
      return structuredClone(
        manifests.get(`${cycleId}::${parcelSetId}::${revision}`) ?? null
      );
    },
    async saveChartCalculation(record) {
      const idx = chartCalculations.findIndex((c) => c.calculationId === record.calculationId);
      if (idx >= 0) chartCalculations[idx] = structuredClone(record);
      else chartCalculations.push(structuredClone(record));
    },
    async getLatestChartCalculation(rankingKind, cycleId, chartId) {
      const matches = chartCalculations.filter(
        (c) =>
          c.metadata.rankingKind === rankingKind &&
          c.metadata.cycleId === cycleId &&
          (!chartId || c.metadata.chartId === chartId)
      );
      if (matches.length === 0) return null;
      return structuredClone(matches[matches.length - 1]);
    },
    async saveStabilityReport(report) {
      const idx = stabilityReports.findIndex((r) => r.reportId === report.reportId);
      if (idx >= 0) stabilityReports[idx] = structuredClone(report);
      else stabilityReports.push(structuredClone(report));
    },
    async listStabilityReports(cycleId) {
      return stabilityReports
        .filter((r) => !cycleId || r.cycleId === cycleId)
        .map((r) => structuredClone(r));
    },
    async saveOpsEvent(event, status = 'open') {
      opsEvents.set(event.record_id, { record: structuredClone(event), status });
    },
    async listOpenOpsEvents() {
      return Array.from(opsEvents.values())
        .filter((e) => e.status === 'open')
        .map((e) => structuredClone(e));
    },
    async hasApprovalTokenBeenUsed(tokenId) {
      return approvalUses.has(tokenId);
    },
    async recordApprovalTokenUse(use) {
      approvalUses.set(use.tokenId, structuredClone(use));
    },
    async savePrenotice(record) {
      prenotices.set(record.prenoticeId, structuredClone(record));
    },
    async listPrenotices(cycleId, chartId) {
      return Array.from(prenotices.values())
        .filter((p) => p.cycleId === cycleId && (!chartId || p.chartId === chartId))
        .map((p) => structuredClone(p));
    },
    async saveCorrection(record) {
      krCorrections.set(record.correctionId, structuredClone(record));
    },
    async getCorrection(correctionId) {
      return structuredClone(krCorrections.get(correctionId) ?? null);
    },
    async listCorrections(rankingKind) {
      return Array.from(krCorrections.values())
        .filter((c) => !rankingKind || c.rankingKind === rankingKind)
        .map((c) => structuredClone(c));
    },
    async savePlaceConflictFlag(flag) {
      placeFlags.set(`${flag.placeId}::${flag.budgetYear}`, structuredClone(flag));
    },
    async getPlaceConflictFlag(placeId, budgetYear) {
      return structuredClone(placeFlags.get(`${placeId}::${budgetYear}`) ?? null);
    },
    async saveDiagnosticSlots(slots) {
      for (const s of slots) diagnosticSlots.set(s.slotId, structuredClone(s));
    },
    async listDiagnosticSlots(diagnosticSetId) {
      return Array.from(diagnosticSlots.values())
        .filter((s) => !diagnosticSetId || s.diagnosticSetId === diagnosticSetId)
        .map((s) => structuredClone(s));
    },
    async saveGate0Table(table) {
      const idx = gate0Tables.findIndex((t) => t.tableId === table.tableId);
      if (idx >= 0) gate0Tables[idx] = structuredClone(table);
      else gate0Tables.push(structuredClone(table));
    },
    async getLatestGate0Table(cycleId) {
      const matches = gate0Tables.filter((t) => t.cycleId === cycleId);
      if (matches.length === 0) return null;
      return structuredClone(matches[matches.length - 1]);
    },
    async saveNewcomerStudy(study) {
      newcomerStudies.set(study.studyId, structuredClone(study));
    },
    async listNewcomerStudies() {
      return Array.from(newcomerStudies.values()).map((s) => structuredClone(s));
    },
    async saveAiPerceptionProfile(record) {
      aiPerceptionProfiles.set(record.record_id, structuredClone(record));
    },
    async listAiPerceptionProfiles(rankingKind) {
      return Array.from(aiPerceptionProfiles.values())
        .filter((p) => !rankingKind || p.payload.ranking_kind === rankingKind)
        .map((p) => structuredClone(p));
    },
    async getQuestionBankCutover() {
      return structuredClone(cutoverConfig);
    },
    async saveQuestionBankCutover(config) {
      cutoverConfig = structuredClone(config);
    },
  };
}

export function createSupabaseRankingStore(): RankingLedgerStore {
  return {
    async getParcelSet(parcelSetId, revision) {
      const admin = createAdminClient();
      const { data: setRow } = await admin
        .from('kr_parcel_sets')
        .select('*')
        .eq('parcel_set_id', parcelSetId)
        .eq('revision', revision)
        .maybeSingle();
      if (!setRow) return null;

      const { data: itemRows } = await admin
        .from('kr_parcel_items')
        .select('*')
        .eq('parcel_set_id', parcelSetId)
        .eq('revision', revision)
        .order('parcel_id', { ascending: true });

      return {
        record_id: String(setRow.record_id),
        contract_version: '1.1',
        producer: 'bsw',
        correlation_id: String(setRow.correlation_id),
        scope_id: String(setRow.scope_id),
        effective_at: String(setRow.frozen_at),
        recorded_at: String(setRow.received_at),
        payload: {
          ranking_kind: setRow.ranking_kind,
          cycle_id: String(setRow.cycle_id),
          parcel_set_id: String(setRow.parcel_set_id),
          revision: Number(setRow.revision),
          parcels: (itemRows ?? []).map((it) => ({
            parcel_id: String(it.parcel_id),
            parcel_revision: Number(it.parcel_revision),
            chart_id: String(it.chart_id),
            locale: String(it.locale),
            market: String(it.market),
            question_fingerprint: String(it.question_fingerprint),
          })),
          panel_fingerprint: String(setRow.panel_fingerprint),
          freeze_sha256: String(setRow.freeze_sha256),
          frozen_at: String(setRow.frozen_at),
          prereg_ref: String(setRow.prereg_ref),
          minors_policy: 'group_only',
          contains_personal_data: false,
        },
      };
    },
    async saveParcelSet(record) {
      const admin = createAdminClient();
      const p = record.payload;
      const { error: setErr } = await admin.from('kr_parcel_sets').insert({
        parcel_set_id: p.parcel_set_id,
        revision: p.revision,
        record_id: record.record_id,
        correlation_id: record.correlation_id,
        scope_id: record.scope_id,
        ranking_kind: p.ranking_kind,
        cycle_id: p.cycle_id,
        panel_fingerprint: p.panel_fingerprint,
        freeze_sha256: p.freeze_sha256,
        frozen_at: p.frozen_at,
        prereg_ref: p.prereg_ref,
        minors_policy: p.minors_policy,
        contains_personal_data: p.contains_personal_data,
      });
      if (setErr) throw new Error(`kr_parcel_sets insert failed: ${setErr.message}`);

      const { error: itemErr } = await admin.from('kr_parcel_items').insert(
        p.parcels.map((it) => ({
          parcel_set_id: p.parcel_set_id,
          revision: p.revision,
          parcel_id: it.parcel_id,
          parcel_revision: it.parcel_revision,
          chart_id: it.chart_id,
          locale: it.locale,
          market: it.market,
          question_fingerprint: it.question_fingerprint,
        }))
      );
      if (itemErr) throw new Error(`kr_parcel_items insert failed: ${itemErr.message}`);
    },
    async recordFreezeConflict(conflict) {
      const admin = createAdminClient();
      const { error } = await admin.from('kr_freeze_conflicts').insert({
        conflict_id: conflict.conflictId,
        parcel_set_id: conflict.parcelSetId,
        revision: conflict.revision,
        existing_freeze_sha256: conflict.existingFreezeSha256,
        incoming_freeze_sha256: conflict.incomingFreezeSha256,
        incoming_record_id: conflict.incomingRecordId,
        detected_at: conflict.detectedAt,
      });
      if (error) throw new Error(`kr_freeze_conflicts insert failed: ${error.message}`);
    },
    async listFreezeConflicts() {
      const admin = createAdminClient();
      const { data } = await admin
        .from('kr_freeze_conflicts')
        .select('*')
        .order('detected_at', { ascending: false });
      return (data ?? []).map((r) => ({
        conflictId: String(r.conflict_id),
        parcelSetId: String(r.parcel_set_id),
        revision: Number(r.revision),
        existingFreezeSha256: String(r.existing_freeze_sha256),
        incomingFreezeSha256: String(r.incoming_freeze_sha256),
        incomingRecordId: String(r.incoming_record_id),
        detectedAt: String(r.detected_at),
      }));
    },
    async recordRejection(rejection) {
      const admin = createAdminClient();
      const { error } = await admin.from('kr_rejected_deliveries').insert({
        rejection_id: rejection.rejectionId,
        request_id: rejection.requestId,
        record_kind: rejection.recordKind,
        producer: rejection.producer,
        rejection_code: rejection.rejectionCode,
        rejected_at: rejection.rejectedAt,
      });
      if (error) throw new Error(`kr_rejected_deliveries insert failed: ${error.message}`);
    },
    async listRejections() {
      const admin = createAdminClient();
      const { data } = await admin
        .from('kr_rejected_deliveries')
        .select('*')
        .order('rejected_at', { ascending: false });
      return (data ?? []).map((r) => ({
        rejectionId: String(r.rejection_id),
        requestId: String(r.request_id),
        recordKind: String(r.record_kind),
        producer: String(r.producer),
        rejectionCode: 'consumer_not_allowed',
        rejectedAt: String(r.rejected_at),
      }));
    },
    async savePlannedSlots(slots) {
      if (slots.length === 0) return;
      const admin = createAdminClient();
      const { error } = await admin.from('kr_planned_slots').upsert(
        slots.map((s) => ({
          slot_id: s.slotId,
          parcel_set_id: s.parcelSetId,
          revision: s.revision,
          freeze_sha256: s.freezeSha256,
          parcel_id: s.parcelId,
          chart_id: s.chartId,
          locale: s.locale,
          market: s.market,
          engine: s.engine,
          model_version: s.modelVersion,
          repeat_no: s.repeatNo,
          status: s.status,
          unattempted_reason: s.unattemptedReason,
        })),
        { onConflict: 'slot_id' }
      );
      if (error) throw new Error(`kr_planned_slots upsert failed: ${error.message}`);
    },
    async listPlannedSlots(parcelSetId, revision) {
      const admin = createAdminClient();
      const { data } = await admin
        .from('kr_planned_slots')
        .select('*')
        .eq('parcel_set_id', parcelSetId)
        .eq('revision', revision)
        .order('slot_id', { ascending: true });
      return (data ?? []).map((s) => ({
        slotId: String(s.slot_id),
        parcelSetId: String(s.parcel_set_id),
        revision: Number(s.revision),
        freezeSha256: String(s.freeze_sha256),
        parcelId: String(s.parcel_id),
        chartId: String(s.chart_id),
        locale: String(s.locale),
        market: String(s.market),
        engine: String(s.engine),
        modelVersion: String(s.model_version),
        repeatNo: Number(s.repeat_no),
        status: s.status as PlannedRankingSlot['status'],
        unattemptedReason: s.unattempted_reason ? String(s.unattempted_reason) : null,
      }));
    },
    async savePublicInputManifest(manifest) {
      const admin = createAdminClient();
      const { error } = await admin.from('kr_public_input_manifests').upsert(
        {
          cycle_id: manifest.cycleId,
          parcel_set_id: manifest.parcelSetId,
          revision: manifest.revision,
          freeze_sha256: manifest.freezeSha256,
          manifest_sha256: manifest.manifestSha256,
          entries: manifest.entries,
          generated_at: manifest.generatedAt,
        },
        { onConflict: 'cycle_id,parcel_set_id,revision' }
      );
      if (error) throw new Error(`kr_public_input_manifests upsert failed: ${error.message}`);
    },
    async getPublicInputManifest(cycleId, parcelSetId, revision) {
      const admin = createAdminClient();
      const { data } = await admin
        .from('kr_public_input_manifests')
        .select('*')
        .eq('cycle_id', cycleId)
        .eq('parcel_set_id', parcelSetId)
        .eq('revision', revision)
        .maybeSingle();
      if (!data) return null;
      return {
        cycleId: String(data.cycle_id),
        parcelSetId: String(data.parcel_set_id),
        revision: Number(data.revision),
        freezeSha256: String(data.freeze_sha256),
        manifestSha256: String(data.manifest_sha256),
        entries: Array.isArray(data.entries) ? data.entries : [],
        generatedAt: String(data.generated_at),
      };
    },
    async saveChartCalculation(record) {
      const admin = createAdminClient();
      const { error } = await admin.from('kr_chart_calculations').upsert(
        {
          calculation_id: record.calculationId,
          cycle_id: record.metadata.cycleId,
          ranking_kind: record.metadata.rankingKind,
          chart_id: record.metadata.chartId,
          parcel_set_id: record.metadata.parcelSetId,
          revision: record.metadata.revision,
          locale: record.metadata.locale,
          market: record.metadata.market,
          display_mode: record.displayMode,
          sort_metric_id: record.sortMetricId,
          model_changed: record.modelChanged,
          mom_comparison_omitted: record.momComparisonOmitted,
          status: record.status,
          hold_reasons: record.holdReasons,
          chart_payload: record,
          created_at: record.createdAt,
        },
        { onConflict: 'calculation_id' }
      );
      if (error) throw new Error(`kr_chart_calculations upsert failed: ${error.message}`);
    },
    async getLatestChartCalculation(rankingKind, cycleId, chartId) {
      const admin = createAdminClient();
      let query = admin
        .from('kr_chart_calculations')
        .select('chart_payload')
        .eq('ranking_kind', rankingKind)
        .eq('cycle_id', cycleId)
        .order('created_at', { ascending: false })
        .limit(1);
      if (chartId) query = query.eq('chart_id', chartId);
      const { data } = await query;
      if (!data || data.length === 0) return null;
      return data[0].chart_payload as CalculatedChartRecord;
    },
    async saveStabilityReport(report) {
      const admin = createAdminClient();
      const { error } = await admin.from('kr_stability_reports').upsert(
        {
          report_id: report.reportId,
          cycle_id: report.cycleId,
          ranking_kind: report.rankingKind,
          chart_id: report.chartId,
          parcel_set_id: report.parcelSetId,
          revision: report.revision,
          locale: report.locale,
          market: report.market,
          top1_flip_rate: report.top1FlipRate,
          engine_overlap_top5: report.engineOverlapTop5,
          repeats: report.repeats,
          format_recommendation: report.formatRecommendation,
          volatile_questions: report.volatileQuestions,
          block_event_id: report.blockEventId,
          created_at: report.createdAt,
        },
        { onConflict: 'report_id' }
      );
      if (error) throw new Error(`kr_stability_reports upsert failed: ${error.message}`);
    },
    async listStabilityReports(cycleId) {
      const admin = createAdminClient();
      let query = admin
        .from('kr_stability_reports')
        .select('*')
        .order('created_at', { ascending: false });
      if (cycleId) query = query.eq('cycle_id', cycleId);
      const { data } = await query;
      return (data ?? []).map((r) => ({
        reportId: String(r.report_id),
        cycleId: String(r.cycle_id),
        rankingKind: r.ranking_kind as KaiRankingKind,
        chartId: String(r.chart_id),
        parcelSetId: String(r.parcel_set_id),
        revision: Number(r.revision),
        locale: String(r.locale),
        market: String(r.market),
        top1FlipRate: Number(r.top1_flip_rate),
        engineOverlapTop5: Number(r.engine_overlap_top5),
        repeats: Number(r.repeats),
        formatRecommendation: r.format_recommendation as StabilityReportRecord['formatRecommendation'],
        volatileQuestions: Array.isArray(r.volatile_questions) ? r.volatile_questions : [],
        blockEventId: r.block_event_id ? String(r.block_event_id) : null,
        createdAt: String(r.created_at),
      }));
    },
    async saveOpsEvent(event, status = 'open') {
      const admin = createAdminClient();
      const { error } = await admin.from('kr_ops_events').upsert(
        {
          record_id: event.record_id,
          correlation_id: event.correlation_id,
          scope_id: event.scope_id,
          event_type: event.payload.event_type,
          severity: event.payload.severity,
          subject_refs: event.payload.subject_refs,
          metric: event.payload.metric ?? {},
          message_code: event.payload.message_code,
          status,
          occurred_at: event.payload.occurred_at,
          recorded_at: event.recorded_at,
          contains_personal_data: event.payload.contains_personal_data,
        },
        { onConflict: 'record_id' }
      );
      if (error) throw new Error(`kr_ops_events upsert failed: ${error.message}`);
    },
    async listOpenOpsEvents() {
      const admin = createAdminClient();
      const { data } = await admin
        .from('kr_ops_events')
        .select('*')
        .eq('status', 'open')
        .order('recorded_at', { ascending: false });
      return (data ?? []).map((r) => {
        const metricObj =
          r.metric && typeof r.metric === 'object' && 'name' in (r.metric as Record<string, unknown>)
            ? (r.metric as { name: string; value: number; threshold: number })
            : undefined;
        return {
          status: 'open' as const,
          record: {
            record_id: String(r.record_id),
            contract_version: '1.1' as const,
            producer: 'kplacelab' as const,
            correlation_id: String(r.correlation_id),
            scope_id: String(r.scope_id),
            effective_at: String(r.occurred_at),
            recorded_at: String(r.recorded_at),
            payload: {
              event_type: r.event_type as OpsEventV11Record['payload']['event_type'],
              severity: r.severity as OpsEventV11Record['payload']['severity'],
              subject_refs: Array.isArray(r.subject_refs) ? r.subject_refs.map(String) : [],
              ...(metricObj ? { metric: metricObj } : {}),
              message_code: String(r.message_code),
              occurred_at: String(r.occurred_at),
              contains_personal_data: false as const,
            },
          },
        };
      });
    },
    async hasApprovalTokenBeenUsed(tokenId) {
      const admin = createAdminClient();
      const { data } = await admin
        .from('kr_approval_token_uses')
        .select('token_id')
        .eq('token_id', tokenId)
        .maybeSingle();
      return Boolean(data);
    },
    async recordApprovalTokenUse(use) {
      const admin = createAdminClient();
      const { error } = await admin.from('kr_approval_token_uses').insert({
        token_id: use.tokenId,
        record_id: use.recordId,
        decision_kind: use.decisionKind,
        target_ref: use.targetRef,
        target_sha256: use.targetSha256,
        paying_customer_count: use.payingCustomerCount,
        prenotice_recorded: use.prenoticeRecorded,
        legal_check: use.legalCheck,
        approvers: use.approvers,
        consumed_at: use.consumedAt,
        expires_at: use.expiresAt,
      });
      if (error) throw new Error(`kr_approval_token_uses insert failed: ${error.message}`);
    },
    async savePrenotice(record) {
      const admin = createAdminClient();
      const { error } = await admin.from('kr_prenotices').upsert(
        {
          prenotice_id: record.prenoticeId,
          cycle_id: record.cycleId,
          ranking_kind: record.rankingKind,
          chart_id: record.chartId,
          entity_id: record.entityId,
          reason_code: record.reasonCode,
          sent_at: record.sentAt,
          reply_status: record.replyStatus,
          reply_correction_id: record.replyCorrectionId,
        },
        { onConflict: 'prenotice_id' }
      );
      if (error) throw new Error(`kr_prenotices upsert failed: ${error.message}`);
    },
    async listPrenotices(cycleId, chartId) {
      const admin = createAdminClient();
      let query = admin.from('kr_prenotices').select('*').eq('cycle_id', cycleId);
      if (chartId) query = query.eq('chart_id', chartId);
      const { data } = await query;
      return (data ?? []).map((r) => ({
        prenoticeId: String(r.prenotice_id),
        cycleId: String(r.cycle_id),
        rankingKind: r.ranking_kind as KaiRankingKind,
        chartId: String(r.chart_id),
        entityId: String(r.entity_id),
        reasonCode: r.reason_code as PrenoticeRecord['reasonCode'],
        sentAt: String(r.sent_at),
        replyStatus: r.reply_status as PrenoticeRecord['replyStatus'],
        replyCorrectionId: r.reply_correction_id ? String(r.reply_correction_id) : null,
      }));
    },
    async saveCorrection(record) {
      const admin = createAdminClient();
      const { error } = await admin.from('kr_corrections').upsert(
        {
          correction_id: record.correctionId,
          cycle_id: record.cycleId,
          cycle_sequence: record.cycleSequence,
          ranking_kind: record.rankingKind,
          chart_id: record.chartId,
          old_url: record.oldUrl,
          status: record.status,
          reason: record.reason,
          updated_summary: record.updatedSummary,
          resolved_at: record.resolvedAt,
          created_at: record.createdAt,
        },
        { onConflict: 'correction_id' }
      );
      if (error) throw new Error(`kr_corrections upsert failed: ${error.message}`);
    },
    async getCorrection(correctionId) {
      const admin = createAdminClient();
      const { data } = await admin
        .from('kr_corrections')
        .select('*')
        .eq('correction_id', correctionId)
        .maybeSingle();
      if (!data) return null;
      return {
        correctionId: String(data.correction_id),
        cycleId: String(data.cycle_id),
        cycleSequence: Number(data.cycle_sequence),
        rankingKind: data.ranking_kind as KaiRankingKind,
        chartId: String(data.chart_id),
        oldUrl: String(data.old_url),
        status: data.status as RankingCorrectionRecord['status'],
        reason: String(data.reason),
        updatedSummary: data.updated_summary ? String(data.updated_summary) : null,
        resolvedAt: data.resolved_at ? String(data.resolved_at) : null,
        createdAt: String(data.created_at),
      };
    },
    async listCorrections(rankingKind) {
      const admin = createAdminClient();
      let query = admin
        .from('kr_corrections')
        .select('*')
        .order('created_at', { ascending: false });
      if (rankingKind) query = query.eq('ranking_kind', rankingKind);
      const { data } = await query;
      return (data ?? []).map((r) => ({
        correctionId: String(r.correction_id),
        cycleId: String(r.cycle_id),
        cycleSequence: Number(r.cycle_sequence),
        rankingKind: r.ranking_kind as KaiRankingKind,
        chartId: String(r.chart_id),
        oldUrl: String(r.old_url),
        status: r.status as RankingCorrectionRecord['status'],
        reason: String(r.reason),
        updatedSummary: r.updated_summary ? String(r.updated_summary) : null,
        resolvedAt: r.resolved_at ? String(r.resolved_at) : null,
        createdAt: String(r.created_at),
      }));
    },
    async savePlaceConflictFlag(flag) {
      const admin = createAdminClient();
      const { error } = await admin.from('kr_place_conflict_flags').upsert(
        {
          place_id: flag.placeId,
          budget_year: flag.budgetYear,
          public_budget_measured: flag.publicBudgetMeasured,
          source_ref: flag.sourceRef,
          commercial_remediation_blocked: flag.commercialRemediationBlocked,
          recorded_at: flag.recordedAt,
        },
        { onConflict: 'place_id,budget_year' }
      );
      if (error) throw new Error(`kr_place_conflict_flags upsert failed: ${error.message}`);
    },
    async getPlaceConflictFlag(placeId, budgetYear) {
      const admin = createAdminClient();
      const { data } = await admin
        .from('kr_place_conflict_flags')
        .select('*')
        .eq('place_id', placeId)
        .eq('budget_year', budgetYear)
        .maybeSingle();
      if (!data) return null;
      return {
        placeId: String(data.place_id),
        budgetYear: Number(data.budget_year),
        publicBudgetMeasured: Boolean(data.public_budget_measured),
        sourceRef: String(data.source_ref),
        commercialRemediationBlocked: Boolean(data.commercial_remediation_blocked),
        recordedAt: String(data.recorded_at),
      };
    },
    async saveDiagnosticSlots(slots) {
      if (slots.length === 0) return;
      const admin = createAdminClient();
      const { error } = await admin.from('kr_diagnostic_slots').upsert(
        slots.map((s) => ({
          slot_id: s.slotId,
          diagnostic_set_id: s.diagnosticSetId,
          question_id: s.questionId,
          engine: s.engine,
          requested_model_version: s.requestedModelVersion,
          responded_model_version: s.respondedModelVersion,
          repeat_no: s.repeatNo,
          locale_support: s.localeSupport,
          web_search_status: s.webSearchStatus,
          status: s.status,
          unattempted_reason: s.unattemptedReason,
        })),
        { onConflict: 'slot_id' }
      );
      if (error) throw new Error(`kr_diagnostic_slots upsert failed: ${error.message}`);
    },
    async listDiagnosticSlots(diagnosticSetId) {
      const admin = createAdminClient();
      let query = admin.from('kr_diagnostic_slots').select('*').order('slot_id', { ascending: true });
      if (diagnosticSetId) query = query.eq('diagnostic_set_id', diagnosticSetId);
      const { data } = await query;
      return (data ?? []).map((s) => ({
        slotId: String(s.slot_id),
        diagnosticSetId: String(s.diagnostic_set_id),
        questionId: String(s.question_id),
        engine: String(s.engine),
        requestedModelVersion: String(s.requested_model_version),
        respondedModelVersion: s.responded_model_version ? String(s.responded_model_version) : null,
        repeatNo: Number(s.repeat_no),
        localeSupport: s.locale_support as DiagnosticPilotSlot['localeSupport'],
        webSearchStatus: s.web_search_status as DiagnosticPilotSlot['webSearchStatus'],
        status: s.status as DiagnosticPilotSlot['status'],
        unattemptedReason: s.unattempted_reason ? String(s.unattempted_reason) : null,
      }));
    },
    async saveGate0Table(table) {
      const admin = createAdminClient();
      const { error } = await admin.from('kr_gate0_tables').upsert(
        {
          table_id: table.tableId,
          cycle_id: table.cycleId,
          entries: table.entries,
          brand_citation_summary: table.brandCitationSummary,
          table_sha256: table.tableSha256,
          gate_ready_event_id: table.gateReadyEventId,
          created_at: table.createdAt,
        },
        { onConflict: 'table_id' }
      );
      if (error) throw new Error(`kr_gate0_tables upsert failed: ${error.message}`);
    },
    async getLatestGate0Table(cycleId) {
      const admin = createAdminClient();
      const { data } = await admin
        .from('kr_gate0_tables')
        .select('*')
        .eq('cycle_id', cycleId)
        .order('created_at', { ascending: false })
        .limit(1);
      if (!data || data.length === 0) return null;
      const r = data[0];
      return {
        tableId: String(r.table_id),
        cycleId: String(r.cycle_id),
        entries: Array.isArray(r.entries) ? r.entries : [],
        brandCitationSummary: r.brand_citation_summary as Gate0DecisionTableRecord['brandCitationSummary'],
        tableSha256: String(r.table_sha256),
        gateReadyEventId: r.gate_ready_event_id ? String(r.gate_ready_event_id) : null,
        createdAt: String(r.created_at),
      };
    },
    async saveNewcomerStudy(study) {
      const admin = createAdminClient();
      const { error } = await admin.from('kr_newcomer_studies').upsert(
        {
          study_id: study.studyId,
          prereg_ref: study.preregRef,
          r1_verdict: study.r1Verdict,
          r2_verdict: study.r2Verdict,
          r3_verdict: study.r3Verdict,
          launchpad_sell_eligible: study.launchpadSellEligible,
          post_hoc_notes: study.postHocNotes,
          created_at: study.createdAt,
        },
        { onConflict: 'study_id' }
      );
      if (error) throw new Error(`kr_newcomer_studies upsert failed: ${error.message}`);

      if (study.pairs.length > 0) {
        const { error: pairErr } = await admin.from('kr_newcomer_pairs').upsert(
          study.pairs.map((p) => ({
            study_id: study.studyId,
            pair_no: p.pairNo,
            treatment_entity_id: p.treatmentEntityId,
            control_entity_id: p.controlEntityId,
            excluded: p.excluded,
            exclusion_reason: p.exclusionReason,
            updated_at: p.updatedAt,
          })),
          { onConflict: 'study_id,pair_no' }
        );
        if (pairErr) throw new Error(`kr_newcomer_pairs upsert failed: ${pairErr.message}`);
      }
    },
    async listNewcomerStudies() {
      const admin = createAdminClient();
      const { data: studies } = await admin
        .from('kr_newcomer_studies')
        .select('*')
        .order('created_at', { ascending: false });
      const { data: pairs } = await admin.from('kr_newcomer_pairs').select('*');
      const pairByStudy = new Map<string, NewcomerStudyRecord['pairs']>();
      for (const p of pairs ?? []) {
        const list = pairByStudy.get(String(p.study_id)) ?? [];
        list.push({
          studyId: String(p.study_id),
          pairNo: Number(p.pair_no),
          treatmentEntityId: String(p.treatment_entity_id),
          controlEntityId: String(p.control_entity_id),
          excluded: Boolean(p.excluded),
          exclusionReason: p.exclusion_reason ? String(p.exclusion_reason) : null,
          updatedAt: String(p.updated_at),
        });
        pairByStudy.set(String(p.study_id), list);
      }
      return (studies ?? []).map((s) => ({
        studyId: String(s.study_id),
        preregRef: String(s.prereg_ref),
        pairs: pairByStudy.get(String(s.study_id)) ?? [],
        pairSummaries: [],
        r1Verdict: s.r1_verdict as NewcomerStudyRecord['r1Verdict'],
        r2Verdict: s.r2_verdict as NewcomerStudyRecord['r2Verdict'],
        r3Verdict: s.r3_verdict as NewcomerStudyRecord['r3Verdict'],
        launchpadSellEligible: Boolean(s.launchpad_sell_eligible),
        r4ExternalNote:
          'R4(AI 유입 증명)는 D-MOMENT와 관제 화면에서만 산출·조회하며 이 저장소는 fan_aggregate를 받지 않습니다.',
        postHocNotes: Array.isArray(s.post_hoc_notes) ? s.post_hoc_notes.map(String) : [],
        createdAt: String(s.created_at),
      }));
    },
    async saveAiPerceptionProfile(record) {
      const admin = createAdminClient();
      const p = record.payload;
      const { error } = await admin.from('kr_ai_perception_profiles').upsert(
        {
          record_id: record.record_id,
          correlation_id: record.correlation_id,
          scope_id: record.scope_id,
          entity_ref: p.entity_ref,
          ranking_kind: p.ranking_kind,
          cycle_id: p.cycle_id,
          parcel_set_id: p.parcel_set_ref.parcel_set_id,
          revision: p.parcel_set_ref.revision,
          locale: p.locale,
          market: p.market,
          model_family: p.model_family,
          model_version: p.model_version,
          data_origin: p.data_origin,
          profile_payload: record,
          contains_personal_data: p.contains_personal_data,
          recorded_at: record.recorded_at,
        },
        { onConflict: 'record_id' }
      );
      if (error) throw new Error(`kr_ai_perception_profiles upsert failed: ${error.message}`);
    },
    async listAiPerceptionProfiles(rankingKind) {
      const admin = createAdminClient();
      let query = admin
        .from('kr_ai_perception_profiles')
        .select('profile_payload')
        .order('recorded_at', { ascending: false });
      if (rankingKind) query = query.eq('ranking_kind', rankingKind);
      const { data } = await query;
      return (data ?? []).map((r) => r.profile_payload as AiPerceptionProfileRecordV11);
    },
    async getQuestionBankCutover() {
      const admin = createAdminClient();
      const { data } = await admin
        .from('kr_question_bank_cutover')
        .select('*')
        .eq('config_key', 'dmoment_direct_ingest')
        .maybeSingle();
      if (!data) return null;
      return {
        configKey: 'dmoment_direct_ingest',
        legacyReadOnly: Boolean(data.legacy_read_only),
        cutoverDate: data.cutover_date ? String(data.cutover_date) : null,
        decisionRef: data.decision_ref ? String(data.decision_ref) : null,
        updatedBy: String(data.updated_by),
        updatedAt: String(data.updated_at),
      };
    },
    async saveQuestionBankCutover(config) {
      const admin = createAdminClient();
      const { error } = await admin.from('kr_question_bank_cutover').upsert(
        {
          config_key: config.configKey,
          legacy_read_only: config.legacyReadOnly,
          cutover_date: config.cutoverDate,
          decision_ref: config.decisionRef,
          updated_by: config.updatedBy,
          updated_at: config.updatedAt,
        },
        { onConflict: 'config_key' }
      );
      if (error) throw new Error(`kr_question_bank_cutover upsert failed: ${error.message}`);
    },
  };
}
