// app/krole/[[...slug]]/route.ts
// FR-119 · ADR-0027: 폐기 결정된 KRole 소비자 공개 표면은 HTTP 410 Gone 을 반환한다.

import { NextResponse } from 'next/server';

function goneResponse() {
  return NextResponse.json(
    {
      ok: false,
      status: 410,
      error: 'Gone',
      message:
        'KRole 소비자 공개 표면은 아키텍처 전환(ADR-0026 · ADR-0027)에 따라 영구 종료되었습니다.',
    },
    { status: 410 }
  );
}

export async function GET() {
  return goneResponse();
}

export async function HEAD() {
  return new NextResponse(null, { status: 410 });
}
