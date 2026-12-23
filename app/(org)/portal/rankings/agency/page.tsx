// app/(org)/portal/rankings/agency/page.tsx
// KR-S05 (로그인 후 확인된 기획사 포털) · CLIENT_ROLES/LAB_ROLES/ops_admin 보호 (GOV_ROLES 차단)

import React from 'react';
import { AgencyDiagnosticsClient } from '@/components/rankings/AgencyDiagnosticsClient';

export const dynamic = 'force-dynamic';

export default function AgencyRankingPortalPage() {
  return (
    <AgencyDiagnosticsClient
      mode="authenticated"
      summary={null}
      entityType="group"
      hasMinorMember={false}
    />
  );
}
