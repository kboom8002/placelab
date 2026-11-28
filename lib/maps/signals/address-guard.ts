// lib/maps/signals/address-guard.ts
// 수집 전 호스트 등록 여부 · 공공 도메인 차단 · 스킴/포트 제한 · SSRF 사설/내부 IP 차단기
// 출처: docs/answerray/adr/0035-page-signal-collection-scope.md §1 · §6, spec/03_COLLECTOR_LENS1.md §1 · §2

import { isBlockedPublicHost } from './lens1';

export interface ResolvedAddressRecord {
  address: string;
  family: 4 | 6;
}

export type DnsLookupAllFn = (
  hostname: string
) => Promise<readonly ResolvedAddressRecord[]>;

export const defaultDnsLookupAll: DnsLookupAllFn = async (hostname: string) => {
  const dnsPromises = await import(/* webpackIgnore: true */ 'dns/promises');
  const rows = await dnsPromises.lookup(hostname, { all: true, verbatim: true });
  return rows.map((r) => ({
    address: r.address,
    family: r.family === 6 ? 6 : 4,
  }));
};

function isBlockedIpv4Bytes(a: number, b: number, c: number, d: number): boolean {
  if ([a, b, c, d].some((x) => !Number.isInteger(x) || x < 0 || x > 255)) {
    return true;
  }
  if (a === 0) return true; // 0.0.0.0/8
  if (a === 10) return true; // 10.0.0.0/8
  if (a === 100 && b >= 64 && b <= 127) return true; // 100.64.0.0/10 (CGNAT)
  if (a === 127) return true; // 127.0.0.0/8 (loopback)
  if (a === 169 && b === 254) return true; // 169.254.0.0/16 (link-local / cloud metadata)
  if (a === 172 && b >= 16 && b <= 31) return true; // 172.16.0.0/12
  if (a === 192 && b === 168) return true; // 192.168.0.0/16
  if (a >= 224) return true; // multicast / reserved / broadcast
  return false;
}

function parseIpv4Bytes(ip: string): [number, number, number, number] | null {
  const parts = ip.split('.');
  if (parts.length !== 4) return null;
  const nums = parts.map((p) => (/^\d+$/.test(p) ? Number(p) : NaN));
  if (nums.some((n) => Number.isNaN(n) || n < 0 || n > 255)) return null;
  return [nums[0], nums[1], nums[2], nums[3]];
}

function parseIpv6Words(rawIp: string): number[] | null {
  const zoneStripped = rawIp.split('%')[0].toLowerCase();
  let working = zoneStripped;

  // 끝부분이 IPv4 점 표기(::ffff:127.0.0.1 등)인 경우 16비트 워드 2개로 치환
  const lastColon = working.lastIndexOf(':');
  if (lastColon !== -1 && working.slice(lastColon + 1).includes('.')) {
    const v4 = parseIpv4Bytes(working.slice(lastColon + 1));
    if (!v4) return null;
    const hi = ((v4[0] << 8) | v4[1]).toString(16);
    const lo = ((v4[2] << 8) | v4[3]).toString(16);
    working = `${working.slice(0, lastColon)}:${hi}:${lo}`;
  }

  const dblParts = working.split('::');
  if (dblParts.length > 2) return null;

  const parseSide = (side: string): number[] | null => {
    if (!side) return [];
    const tokens = side.split(':');
    const out: number[] = [];
    for (const t of tokens) {
      if (!/^[0-9a-f]{1,4}$/.test(t)) return null;
      out.push(parseInt(t, 16));
    }
    return out;
  };

  if (dblParts.length === 1) {
    const words = parseSide(dblParts[0]);
    return words && words.length === 8 ? words : null;
  }

  const left = parseSide(dblParts[0]);
  const right = parseSide(dblParts[1]);
  if (!left || !right || left.length + right.length >= 8) return null;
  const zeros = new Array<number>(8 - left.length - right.length).fill(0);
  return [...left, ...zeros, ...right];
}

export function detectIpFamily(rawIp: string): 0 | 4 | 6 {
  const trimmed = rawIp.trim().replace(/^\[|\]$/g, '');
  if (!trimmed) return 0;
  if (parseIpv4Bytes(trimmed)) return 4;
  if (trimmed.includes(':') && parseIpv6Words(trimmed)) return 6;
  return 0;
}

/**
 * 사설·루프백·링크로컬·메타데이터·예약 대역 IP(IPv4, IPv6, IPv4-mapped IPv6 포함)인지 판별한다.
 */
export function isBlockedIpAddress(rawIp: string): boolean {
  const trimmed = rawIp.trim().replace(/^\[|\]$/g, '');
  const ipVersion = detectIpFamily(trimmed);
  if (ipVersion === 4) {
    const bytes = parseIpv4Bytes(trimmed);
    return bytes ? isBlockedIpv4Bytes(bytes[0], bytes[1], bytes[2], bytes[3]) : true;
  }

  const words = parseIpv6Words(trimmed);
  if (!words) return true;

  // :: (unspecified) 또는 ::1 (loopback)
  const firstSevenZero = words.slice(0, 7).every((w) => w === 0);
  if (firstSevenZero && (words[7] === 0 || words[7] === 1)) {
    return true;
  }

  // fc00::/7 (Unique Local)
  if ((words[0] & 0xfe00) === 0xfc00) return true;
  // fe80::/10 (Link-Local)
  if ((words[0] & 0xffc0) === 0xfe80) return true;
  // ff00::/8 (Multicast)
  if ((words[0] & 0xff00) === 0xff00) return true;

  // IPv4-mapped (::ffff:a.b.c.d) 또는 IPv4-compatible (::a.b.c.d) 풀어서 동일 검사
  const firstFiveZero = words.slice(0, 5).every((w) => w === 0);
  if (firstFiveZero && (words[5] === 0xffff || words[5] === 0)) {
    const a = (words[6] >> 8) & 0xff;
    const b = words[6] & 0xff;
    const c = (words[7] >> 8) & 0xff;
    const d = words[7] & 0xff;
    return isBlockedIpv4Bytes(a, b, c, d);
  }

  return false;
}

export function normalizeDomain(domain: string): string {
  return domain
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//, '')
    .replace(/\/.*$/, '')
    .replace(/:\d+$/, '')
    .replace(/^\.+|\.+$/g, '');
}

export function isHostInRegisteredDomains(
  host: string,
  allowedDomains: readonly string[]
): boolean {
  const cleanHost = normalizeDomain(host);
  if (!cleanHost) return false;

  for (const rawDomain of allowedDomains) {
    const d = normalizeDomain(rawDomain);
    if (!d) continue;
    if (cleanHost === d || cleanHost.endsWith(`.${d}`)) {
      return true;
    }
  }
  return false;
}

export type AddressGuardOutcome =
  | {
      ok: true;
      parsedUrl: URL;
      host: string;
      verifiedAddress: ResolvedAddressRecord;
    }
  | {
      ok: false;
      kind: 'pre_reject';
      code: 'BLOCKED_PUBLIC_DOMAIN_SUFFIX' | 'BLOCKED_HOST_NOT_REGISTERED';
      message: string;
    }
  | {
      ok: false;
      kind: 'fetch_error';
      fetchError: 'blocked_address' | 'dns';
      message: string;
    };

export async function guardTargetUrl(params: {
  targetUrl: string;
  allowedDomains: readonly string[];
  lookupImpl?: DnsLookupAllFn;
}): Promise<AddressGuardOutcome> {
  let parsed: URL;
  try {
    parsed = new URL(params.targetUrl);
  } catch {
    return {
      ok: false,
      kind: 'fetch_error',
      fetchError: 'blocked_address',
      message: '유효하지 않은 URL 형식입니다',
    };
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return {
      ok: false,
      kind: 'fetch_error',
      fetchError: 'blocked_address',
      message: `허용되지 않은 스킴입니다: ${parsed.protocol}`,
    };
  }

  if (parsed.username || parsed.password) {
    return {
      ok: false,
      kind: 'fetch_error',
      fetchError: 'blocked_address',
      message: '자격 증명이 포함된 URL 은 허용하지 않습니다',
    };
  }

  if (parsed.port !== '') {
    const allowedDefaultPort =
      (parsed.protocol === 'http:' && parsed.port === '80') ||
      (parsed.protocol === 'https:' && parsed.port === '443');
    if (!allowedDefaultPort) {
      return {
        ok: false,
        kind: 'fetch_error',
        fetchError: 'blocked_address',
        message: `허용되지 않은 포트입니다: ${parsed.port} (80·443 만 허용)`,
      };
    }
  }

  const host = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, '');

  if (isBlockedPublicHost(host)) {
    return {
      ok: false,
      kind: 'pre_reject',
      code: 'BLOCKED_PUBLIC_DOMAIN_SUFFIX',
      message: `BLOCKED_PUBLIC_DOMAIN_SUFFIX: ${host} (INV-17)`,
    };
  }

  if (!isHostInRegisteredDomains(host, params.allowedDomains)) {
    return {
      ok: false,
      kind: 'pre_reject',
      code: 'BLOCKED_HOST_NOT_REGISTERED',
      message: `BLOCKED_HOST_NOT_REGISTERED: ${host}`,
    };
  }

  const hostIpFamily = detectIpFamily(host);
  if (hostIpFamily !== 0) {
    if (isBlockedIpAddress(host)) {
      return {
        ok: false,
        kind: 'fetch_error',
        fetchError: 'blocked_address',
        message: `차단 대역 IP 직접 호출 거부: ${host}`,
      };
    }
    return {
      ok: true,
      parsedUrl: parsed,
      host,
      verifiedAddress: { address: host, family: hostIpFamily },
    };
  }

  const lookup = params.lookupImpl ?? defaultDnsLookupAll;
  let records: readonly ResolvedAddressRecord[];
  try {
    records = await lookup(host);
  } catch {
    return {
      ok: false,
      kind: 'fetch_error',
      fetchError: 'dns',
      message: `DNS 이름 해석 실패: ${host}`,
    };
  }

  if (!records || records.length === 0) {
    return {
      ok: false,
      kind: 'fetch_error',
      fetchError: 'dns',
      message: `DNS 응답 주소 없음: ${host}`,
    };
  }

  for (const rec of records) {
    if (isBlockedIpAddress(rec.address)) {
      return {
        ok: false,
        kind: 'fetch_error',
        fetchError: 'blocked_address',
        message: `사설·내부 대역 주소 감지(${rec.address})로 연결을 거절합니다`,
      };
    }
  }

  return {
    ok: true,
    parsedUrl: parsed,
    host,
    verifiedAddress: records[0],
  };
}
