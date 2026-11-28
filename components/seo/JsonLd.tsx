// components/seo/JsonLd.tsx
// AGENTS.md §7: 모든 공개 페이지에 유효한 JSON-LD 구조화 데이터를 안전하게 삽입한다.
import React from 'react';

interface JsonLdProps {
  data: Record<string, unknown> | ReadonlyArray<Record<string, unknown>>;
}

export function JsonLd({ data }: JsonLdProps) {
  const safeJson = JSON.stringify(data).replace(/</g, '\\u003c');
  return (
    <script
      type="application/ld+json"
      dangerouslySetInnerHTML={{ __html: safeJson }}
    />
  );
}
