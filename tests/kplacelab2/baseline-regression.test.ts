// tests/kplacelab2/baseline-regression.test.ts
// KPlaceLab 2.0 Step 2: baseline.mjs 6건 RED 회귀 테스트 및 정책 거부 vs 런타임 오류 구분 검증
// 공통 원본(docs/KPlaceLab_2_0_Repo_Kit_KO/)은 수정하지 않고 제품 코드의 계약을 먼저 테스트한다.

import assert from 'node:assert/strict';
import {
  DuplicatePlanSlotError,
  EvidenceIntegrityError,
  PayloadHashConflictError,
  UnsupportedCitationClaimError,
  X03PolicyError,
  reconcileX03Window,
  reconcileX03WindowStrict,
  type X03ObservationEvent,
  type X03PlannedSlot,
} from '../../lib/gap-service/x03-reconciler';
import { computeClusterBootstrapCI } from '../../lib/jeongdap/stats';

export async function runBaselineRegressionTests() {
  const planA: X03PlannedSlot = {
    slotId: 'a',
    questionKey: 'q',
    market: 'KR',
    locale: 'ko',
    surfaceId: 'mock',
    track: 'natural',
  };

  const validEventA: X03ObservationEvent = {
    slotId: 'a',
    track: 'natural',
    terminal: 'answer',
    attempts: 1,
    search: 'no',
    evidenceRef: 'mockref',
    adopted: true,
    naturalMention: true,
    targetCited: false,
    claimSupported: false,
  };

  // 1. 정상 & 동일 재전송 멱등성
  const normalRes = reconcileX03Window([planA], [validEventA]);
  assert.equal(normalRes.T, 1);
  assert.equal(normalRes.N, 1);
  assert.equal(normalRes.C, 0);
  assert.equal(normalRes.Mc, 0);

  const replayRes = reconcileX03Window([planA], [validEventA, validEventA]);
  assert.equal(replayRes.T, 1);
  assert.equal(replayRes.N, 1);

  // 2. 계획 슬롯 중복([p, p]) -> 허용 금지 (T=0, N=0 및 Strict 모드 DuplicatePlanSlotError)
  const dupRes = reconcileX03Window([planA, planA], [validEventA]);
  assert.equal(dupRes.N, 0, '중복 계획 슬롯이 유효 N으로 채택되면 안 됩니다');
  assert.equal(dupRes.T, 0, '중복 계획 슬롯은 활성 T에서 격리되어야 합니다');
  assert.ok(dupRes.quarantinedDuplicatePlanSlotIds.includes('a'));
  assert.throws(
    () => reconcileX03WindowStrict([planA, planA], [validEventA]),
    (err: unknown) => err instanceof DuplicatePlanSlotError && err instanceof X03PolicyError
  );

  // 3. 미채택(adopted: false) 단독 응답 -> N=0
  const unadoptedRes = reconcileX03Window([planA], [{ ...validEventA, adopted: false }]);
  assert.equal(unadoptedRes.N, 0, 'adopted=false 단독 이벤트는 유효 N에 포함되면 안 됩니다');
  assert.ok(unadoptedRes.unadoptedEventSlotIds.includes('a'));

  // 4. 증거 누락(evidenceRef: null) -> N=0 및 Strict 모드 EvidenceIntegrityError
  const noEvidenceRes = reconcileX03Window([planA], [{ ...validEventA, evidenceRef: null }]);
  assert.equal(noEvidenceRes.N, 0, 'evidenceRef=null 응답은 유효 N으로 채택되면 안 됩니다');
  assert.ok(noEvidenceRes.missingEvidenceSlotIds.includes('a'));
  assert.throws(
    () => reconcileX03WindowStrict([planA], [{ ...validEventA, evidenceRef: null }]),
    (err: unknown) => err instanceof EvidenceIntegrityError && err instanceof X03PolicyError
  );

  // 5. 표시 인용(targetCited=false) 없이 claimSupported=true -> Mc <= C 위반 차단
  const unsupportedRes = reconcileX03Window([planA], [{ ...validEventA, claimSupported: true }]);
  assert.equal(unsupportedRes.N, 1);
  assert.equal(unsupportedRes.C, 0);
  assert.equal(unsupportedRes.Mc, 0, 'targetCited=false 인데 Mc가 증가하면 안 됩니다 (Mc <= C)');
  assert.ok(
    unsupportedRes.integrityViolations.some((v) => v.code === 'CLAIM_SUPPORTED_WITHOUT_DISPLAYED_CITATION')
  );
  assert.throws(
    () => reconcileX03WindowStrict([planA], [{ ...validEventA, claimSupported: true }]),
    (err: unknown) => err instanceof UnsupportedCitationClaimError && err instanceof X03PolicyError
  );

  // 6. deliveryId 동일 + payloadHash 상이 -> PayloadHashConflictError 구분 검증
  assert.throws(
    () =>
      reconcileX03WindowStrict(
        [planA],
        [
          { ...validEventA, deliveryId: 'deliv-1', payloadHash: 'hash-aaa' },
          { ...validEventA, deliveryId: 'deliv-1', payloadHash: 'hash-bbb' },
        ]
      ),
    (err: unknown) => err instanceof PayloadHashConflictError && err instanceof X03PolicyError
  );

  // 7. 동일 clusterId 10행 복제 -> 독립군 1개, 최소 셀 크기 미달
  const sameFamily = computeClusterBootstrapCI(
    Array.from({ length: 10 }, (_, i) => ({
      clusterId: 'same',
      outcomes: [1, 2, 3].map(() => i < 5),
    }))
  );
  assert.equal(sameFamily.clusterCount, 1, '동일 clusterId 10행은 1개 군집으로 병합되어야 합니다');
  assert.equal(sameFamily.meetsMinCellSize, false, '군집 1개는 최소 셀 크기(10)를 충족할 수 없습니다');

  // 8. 빈 표본([]) -> point/lower/upper = null (0/0 은 null)
  const emptyStats = computeClusterBootstrapCI([]);
  assert.equal(emptyStats.point, null, '빈 표본의 추정치는 0이 아니라 null이어야 합니다');
  assert.equal(emptyStats.lower, null);
  assert.equal(emptyStats.upper, null);

  // 9. 불균형 군집(9/10, 0/1) -> 질문군 동등 가중 평균 0.45 (레거시 호출 평균 0.8182와 분리)
  const unbalanced = computeClusterBootstrapCI([
    { clusterId: 'q1', outcomes: Array(9).fill(true).concat(false) },
    { clusterId: 'q2', outcomes: [false] },
  ]);
  assert.equal(unbalanced.point, 0.45, '질문군 동등 가중 추정량은 (0.9 + 0.0)/2 = 0.45여야 합니다');
  assert.equal(unbalanced.rawPoint, 0.8182, '원시 호출 평균(9/11)은 rawPoint에 별도 병기해야 합니다');
}

if (process.argv[1]?.endsWith('baseline-regression.test.ts')) {
  runBaselineRegressionTests()
    .then(() => {
      console.log('PASS baseline-regression.test.ts');
    })
    .catch((err) => {
      console.error('FAIL baseline-regression.test.ts:', err);
      process.exit(1);
    });
}
