// lib/kplacelab2/store.ts
// KPlaceLab 2.0 영속 런타임 저장소 (로컬 private/kpl2-runtime/ 파일 기반 + 503 장애 주입/시뮬레이션 지원)
// - INV-6 & 보안: private/ 는 .gitignore 에 등록되어 커밋되지 않는다.
// - P01: 시연(synthetic)과 실측(live)/재현(replay) 데이터를 워크스페이스·파일 단위로 분리한다.

import fs from 'node:fs';
import path from 'node:path';
import type {
  FrozenStudyVersion,
  IdentityCsvRow,
  QuestionCsvRow,
  SkuCsvRow,
  FieldCsvRow,
  StudyAudience,
  StudyVertical,
} from './study-freeze';
import type { StudyRunRecord } from './execution-engine';
import type { BlindReviewItem, TemporalFactRecord } from './facts-and-review';
import type { SealedSnapshotRecord } from './exports';
import type { ClonedRegionStudy, KillSwitchState } from './ops-governance';
import type { DataOrigin } from './origin-guard';
import type { MedicalApprovalGrant } from '../governance/medical-policy';

export class StorePersistenceError extends Error {
  readonly code = 'STORE_PERSISTENCE_UNAVAILABLE';
  readonly statusCode = 503;

  constructor(message: string) {
    super(message);
    this.name = 'StorePersistenceError';
  }
}

export interface Kpl2StoredStudy {
  workspaceId: string;
  studyId: string;
  title: string;
  vertical: StudyVertical;
  audience: StudyAudience;
  origin: DataOrigin;
  region: string;
  ownerId: string;
  budgetLimitUsd: number;
  currency: 'USD' | 'KRW';
  pricingVersion: string;
  preregHash: string;
  policyHash: string;
  targetDifferencePp: number | null;
  questions: QuestionCsvRow[];
  identities: IdentityCsvRow[];
  skus: SkuCsvRow[];
  fieldFacts: FieldCsvRow[];
  medicalApproval: MedicalApprovalGrant | null;
  versions: FrozenStudyVersion[];
  runs: StudyRunRecord[];
  facts: TemporalFactRecord[];
  reviewItems: BlindReviewItem[];
  snapshots: SealedSnapshotRecord[];
  createdAt: string;
  updatedAt: string;
}

export interface Kpl2StoreSnapshot {
  studies: Record<string, Kpl2StoredStudy>; // key: `${workspaceId}::${studyId}`
  clonedTemplates: ClonedRegionStudy[];
  killSwitch: KillSwitchState;
  privateEvidenceRaw: Record<string, { sha256: string; text: string; capturedAt: string }>;
}

const DEFAULT_RUNTIME_DIR = path.resolve(process.cwd(), 'private', 'kpl2-runtime');

export class FileKpl2Store {
  private readonly filePath: string;
  private forceFail = false;

  constructor(runtimeDir = DEFAULT_RUNTIME_DIR, fileName = 'kpl2-store.json') {
    this.filePath = path.join(runtimeDir, fileName);
  }

  setSimulateFailure(fail: boolean): void {
    this.forceFail = fail;
  }

  private ensureAvailable(): void {
    if (this.forceFail) {
      throw new StorePersistenceError('원장 저장소에 연결할 수 없습니다 (503 fail-closed)');
    }
  }

  readAll(): Kpl2StoreSnapshot {
    this.ensureAvailable();
    if (!fs.existsSync(this.filePath)) {
      return {
        studies: {},
        clonedTemplates: [],
        killSwitch: {
          dispatchEnabled: true,
          exportEnabled: true,
          updatedBy: 'system',
          updatedAt: new Date().toISOString(),
          preservedEvidenceRefs: [],
        },
        privateEvidenceRaw: {},
      };
    }
    try {
      const raw = fs.readFileSync(this.filePath, 'utf8');
      return JSON.parse(raw) as Kpl2StoreSnapshot;
    } catch (err) {
      throw new StorePersistenceError(
        `원장 읽기 실패: ${err instanceof Error ? err.message : 'unknown'}`
      );
    }
  }

  writeAll(data: Kpl2StoreSnapshot): void {
    this.ensureAvailable();
    try {
      const dir = path.dirname(this.filePath);
      fs.mkdirSync(dir, { recursive: true });
      const tmp = `${this.filePath}.tmp`;
      fs.writeFileSync(tmp, JSON.stringify(data, null, 2), 'utf8');
      fs.renameSync(tmp, this.filePath);
    } catch (err) {
      throw new StorePersistenceError(
        `원장 저장 실패: ${err instanceof Error ? err.message : 'unknown'}`
      );
    }
  }

  getStudy(workspaceId: string, studyId: string): Kpl2StoredStudy | null {
    const db = this.readAll();
    return db.studies[`${workspaceId}::${studyId}`] ?? null;
  }

  findStudyByIdAnyWorkspace(studyId: string): Kpl2StoredStudy | null {
    const db = this.readAll();
    return Object.values(db.studies).find((s) => s.studyId === studyId) ?? null;
  }

  listStudiesForWorkspace(workspaceId: string, isOps: boolean): Kpl2StoredStudy[] {
    const db = this.readAll();
    const all = Object.values(db.studies);
    return isOps ? all : all.filter((s) => s.workspaceId === workspaceId);
  }

  saveStudy(study: Kpl2StoredStudy): void {
    const db = this.readAll();
    study.updatedAt = new Date().toISOString();
    db.studies[`${study.workspaceId}::${study.studyId}`] = study;
    this.writeAll(db);
  }
}

let singletonStore: FileKpl2Store | null = null;

export function getKpl2Store(): FileKpl2Store {
  if (!singletonStore) {
    singletonStore = new FileKpl2Store();
  }
  return singletonStore;
}
