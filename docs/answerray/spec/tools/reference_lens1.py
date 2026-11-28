#!/usr/bin/env python3
"""렌즈 1 참조 구현 (규칙 설명용 · 표준 라이브러리만 사용 · 네트워크 없음).

제품 코드는 TypeScript 로 `lib/maps/signals/` 에 작성한다. 이 파일은
`spec/fixtures/cases/*/expected.json` 을 만들고 검증하는 기준이다.
규칙 본문은 spec/02 · spec/04 · spec/05, 임계값의 상태는 모두 [가설] 이다.

사용:
  python3 spec/tools/reference_lens1.py <case 디렉터리>      # 결과 JSON 출력
"""
import hashlib
import json
import pathlib
import re
import sys
from html.parser import HTMLParser

METHOD_VERSION = "aray-lens1-v0.1.0"
# lib/constants/scanner.ts 의 SCANNER_UA 와 같은 값이어야 한다 (INV-5).
SCANNER_UA = "JeongdapNoteBot/1.0 (+https://jeongdap.kr/bot; contact@jeongdap.kr)"
SELF_UA_TOKEN = "JeongdapNoteBot"

# 수집기 분류 (spec/02 §3). 이름은 각 사의 공개 안내 기준, 확인일 2026-11-28.
BOT_CLASSES = {
    "search_index": ["OAI-SearchBot", "PerplexityBot", "Claude-SearchBot", "Googlebot", "Bingbot"],
    "user_fetch": ["ChatGPT-User", "Claude-User", "Perplexity-User"],
    "training": ["GPTBot", "ClaudeBot", "Google-Extended", "CCBot"],
}

# [가설] 임계값 — spec/02 §5. 바꾸면 METHOD_VERSION 을 올린다.
SPA_TEXT_MAX = 200
IMG_TEXT_MAX = 400
IMG_MIN_COUNT = 3
IMG_NO_ALT_RATIO = 0.5
ROOT_IDS = {"root", "app", "__next", "__nuxt"}

BLOCKED_HOST_SUFFIXES = (".go.kr", ".gov", ".korea.kr")  # eligibility.ts 와 같은 목록


# ---------------------------------------------------------------- robots.txt
def parse_robots(text):
    """RFC 9309 방식의 그룹 파싱. 반환: [(agents[], rules[(kind, pattern)])], sitemap 선언 여부."""
    groups, agents, rules, seen_rule, sitemap = [], [], [], False, False
    for raw in (text or "").splitlines():
        line = raw.split("#", 1)[0].strip()
        if ":" not in line:
            continue
        key, val = line.split(":", 1)
        key, val = key.strip().lower(), val.strip()
        if key == "user-agent":
            if seen_rule:
                groups.append((agents, rules))
                agents, rules, seen_rule = [], [], False
            agents.append(val.lower())
        elif key in ("allow", "disallow"):
            seen_rule = True
            if agents:
                rules.append((key, val))
        elif key == "sitemap":
            sitemap = True
    if agents:
        groups.append((agents, rules))
    return groups, sitemap


def _pattern_to_regex(pattern):
    out, anchored = "", pattern.endswith("$")
    body = pattern[:-1] if anchored else pattern
    for ch in body:
        out += ".*" if ch == "*" else re.escape(ch)
    return re.compile("^" + out + ("$" if anchored else ""))


def is_allowed(groups, ua_token, path):
    """가장 구체적인 그룹(이름 일치 > *)을 고르고, 가장 긴 패턴이 이긴다. 길이가 같으면 allow."""
    token = ua_token.lower()
    chosen = [r for a, r in groups if token in a]
    if not chosen:
        chosen = [r for a, r in groups if "*" in a]
    best_len, best_kind = -1, "allow"
    for rules in chosen:
        for kind, pattern in rules:
            if pattern == "":
                continue  # 빈 Disallow 는 제한 없음
            if _pattern_to_regex(pattern).match(path):
                length = len(pattern)
                if length > best_len or (length == best_len and kind == "allow"):
                    best_len, best_kind = length, kind
    return best_kind == "allow"


def robots_verdicts(robots_status, robots_text, path):
    """수집기 분류별 판정. undetermined 는 반드시 사유를 동반한다 (INV-2 의 원칙)."""
    if robots_status in (404, 410):
        return {k: "no_file" for k in BOT_CLASSES}, None, False, True
    if robots_status != 200:
        reason = "robots_timeout" if robots_status is None else (
            "robots_5xx" if 500 <= robots_status <= 599 else "robots_unexpected_status")
        return {k: "undetermined" for k in BOT_CLASSES}, reason, False, None
    groups, sitemap = parse_robots(robots_text)
    verdicts = {}
    for cls, bots in BOT_CLASSES.items():
        allowed = [is_allowed(groups, b, path) for b in bots]
        verdicts[cls] = "open" if all(allowed) else ("blocked_all" if not any(allowed) else "blocked_selective")
    return verdicts, None, sitemap, is_allowed(groups, SELF_UA_TOKEN, path)


# ---------------------------------------------------------------- HTML
class _Page(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.stack, self.text, self.title = [], [], []
        self.img = self.img_no_alt = self.script = self.table = self.dl = self.pdf = 0
        self.noindex = self.canonical = self.noscript = False
        self.jsonld_raw, self._jsonld, self._in_jsonld = [], [], False
        self.root_ids, self.root_text = {}, {}

    def handle_starttag(self, tag, attrs):
        a = {k: (v or "") for k, v in attrs}
        if tag == "img":
            self.img += 1
            if len(a.get("alt", "").strip()) < 10:
                self.img_no_alt += 1
            return
        if tag == "meta":
            if a.get("name", "").lower() in ("robots", "googlebot") and "noindex" in a.get("content", "").lower():
                self.noindex = True
            return
        if tag == "link":
            if a.get("rel", "").lower() == "canonical":
                self.canonical = True
            return
        if tag in ("br", "hr", "input", "source", "wbr", "area", "base", "col", "embed", "param", "track"):
            return
        if tag == "script":
            self.script += 1
            self._in_jsonld = a.get("type", "").lower() == "application/ld+json"
            self._jsonld = []
        elif tag == "table":
            self.table += 1
        elif tag == "dl":
            self.dl += 1
        elif tag == "noscript":
            self.noscript = True
        elif tag == "a" and a.get("href", "").lower().split("?")[0].endswith(".pdf"):
            self.pdf += 1
        if a.get("id") in ROOT_IDS:
            self.root_ids[a["id"]] = len(self.stack)
            self.root_text[a["id"]] = 0
        self.stack.append(tag)

    def handle_startendtag(self, tag, attrs):
        self.handle_starttag(tag, attrs)
        if self.stack and self.stack[-1] == tag and tag not in ("img", "meta", "link"):
            self.handle_endtag(tag)

    def handle_endtag(self, tag):
        if tag == "script" and self._in_jsonld:
            self.jsonld_raw.append("".join(self._jsonld))
            self._in_jsonld = False
        if tag in self.stack:
            while self.stack and self.stack.pop() != tag:
                pass
        for rid, depth in list(self.root_ids.items()):
            if len(self.stack) <= depth:
                del self.root_ids[rid]

    def handle_data(self, data):
        if self._in_jsonld:
            self._jsonld.append(data)
            return
        if "script" in self.stack or "style" in self.stack:
            return
        if "title" in self.stack:
            self.title.append(data)
            return
        if "body" in self.stack:
            self.text.append(data)
            for rid in self.root_ids:
                self.root_text[rid] += len(data.strip())


def _compact(text):
    return re.sub(r"[\s,]", "", text or "")


def number_tokens(text):
    """두 자리 이상 숫자 토큰(자릿수 쉼표 제거). 한 자리 숫자는 우연 일치가 많아 대조에 쓰지 않는다."""
    found = re.findall(r"\d[\d,]*\d|\d", text or "")
    return sorted({t.replace(",", "") for t in found if len(t.replace(",", "")) >= 2})


def value_in_text(value_raw, text):
    """정본 값이 글 안에 있는가. 숫자가 있으면 숫자 토큰이 모두 같은 토큰으로 있어야 한다
    (18000 은 118000 과 일치하지 않는다). 숫자가 없으면 공백을 뺀 문자열 포함으로 본다."""
    nums = number_tokens(value_raw)
    if nums:
        hay = set(number_tokens(text))
        return all(n in hay for n in nums)
    return bool((value_raw or "").strip()) and _compact(value_raw) in _compact(text)


_NUMERIC_LEAF = re.compile(r"^[\s₩$]*(\d[\d,]*)(\.\d+)?\s*(원|KRW|krw|%)?\s*$")


def _walk_numeric_leaves(node):
    """구조화 데이터의 값 가운데 숫자 그 자체인 것만 (날짜·주소·전화·URL 은 제외)."""
    if isinstance(node, dict):
        for k, v in node.items():
            if not k.startswith("@"):
                yield from _walk_numeric_leaves(v)
    elif isinstance(node, list):
        for v in node:
            yield from _walk_numeric_leaves(v)
    elif isinstance(node, bool):
        return
    elif isinstance(node, (int, float)):
        yield str(int(node)) if float(node).is_integer() else str(node)
    elif isinstance(node, str):
        m = _NUMERIC_LEAF.match(node)
        if m:
            yield m.group(1).replace(",", "")


def _walk_strings(node):
    if isinstance(node, dict):
        for k, v in node.items():
            if not k.startswith("@"):
                yield from _walk_strings(v)
    elif isinstance(node, list):
        for v in node:
            yield from _walk_strings(v)
    elif isinstance(node, (str, int, float)) and not isinstance(node, bool):
        yield str(node)


def extract_page(html):
    p = _Page()
    p.feed(html)
    body_text = re.sub(r"\s+", " ", " ".join(p.text)).strip()
    jsonld_docs, jsonld_valid = [], True
    for raw in p.jsonld_raw:
        try:
            jsonld_docs.append(json.loads(raw))
        except ValueError:
            jsonld_valid = False
    jsonld_text = " ".join(s for d in jsonld_docs for s in _walk_strings(d))
    jsonld_numbers = sorted({n for d in jsonld_docs for n in _walk_numeric_leaves(d) if len(n) >= 2})
    types = sorted({t for d in jsonld_docs for t in _types(d)})
    root_empty = any(n == 0 for n in p.root_text.values()) if p.root_text else False
    return {
        "body_text": body_text,
        "jsonld_text": jsonld_text,
        "jsonld_numbers": jsonld_numbers,
        "metrics": {
            "body_text_chars": len(body_text),
            "title_chars": len("".join(p.title).strip()),
            "img_count": p.img,
            "img_without_alt_count": p.img_no_alt,
            "script_count": p.script,
            "table_count": p.table,
            "dl_count": p.dl,
            "pdf_link_count": p.pdf,
            "noscript_present": p.noscript,
            "root_container_empty": root_empty,
            "canonical_present": p.canonical,
        },
        "meta_noindex": p.noindex,
        "jsonld_present": bool(p.jsonld_raw),
        "jsonld_valid": bool(p.jsonld_raw) and jsonld_valid,
        "jsonld_types": types,
    }


def _types(node):
    if isinstance(node, dict):
        t = node.get("@type")
        if isinstance(t, str):
            yield t
        elif isinstance(t, list):
            yield from (x for x in t if isinstance(x, str))
        for v in node.values():
            yield from _types(v)
    elif isinstance(node, list):
        for v in node:
            yield from _types(v)


# ---------------------------------------------------------------- 신호 조립
def host_blocked(host):
    return host.lower().endswith(BLOCKED_HOST_SUFFIXES)


def collect(case, html, robots_text):
    """case.json + 본문 + robots.txt → PageSignal · 사실 대조 · 원인 신호(3값) · 진단."""
    url = case["target_url"]
    m = re.match(r"^https?://([^/]+)(/.*)?$", url)
    host, path = m.group(1).lower(), (m.group(2) or "/")
    if host_blocked(host):
        raise ValueError("BLOCKED_PUBLIC_DOMAIN_SUFFIX: %s (INV-17)" % host)

    verdicts, und_reason, sitemap, self_allowed = robots_verdicts(case.get("robots_status"), robots_text, path)
    signal = {
        "method_version": METHOD_VERSION,
        "collector_ua": SCANNER_UA,
        "target_url": url,
        "host": host,
        "collected_at": case["collected_at"],
        "robots_self_allowed": self_allowed,
        "robots_search_index": verdicts["search_index"],
        "robots_user_fetch": verdicts["user_fetch"],
        "robots_training": verdicts["training"],
        "robots_undetermined_reason": und_reason,
        "sitemap_declared": sitemap,
    }
    fetched = self_allowed is True and case.get("http_status") is not None
    if self_allowed is False:
        # INV-5: 우리 수집기를 거부하면 그 사실만 기록하고 본문을 요청하지 않는다.
        signal.update({"http_status": None, "fetch_error": "robots_disallowed_self"})
    elif self_allowed is None:
        # robots.txt 를 읽지 못했으면 허용으로 간주하지 않는다. 본문을 요청하지 않는다.
        signal.update({"http_status": None, "fetch_error": "robots_undetermined"})
    elif case.get("http_status") is None:
        signal.update({"http_status": None, "fetch_error": case.get("fetch_error", "timeout")})
    else:
        signal.update({"http_status": case["http_status"], "fetch_error": None})

    page = extract_page(html) if (fetched and case["http_status"] == 200) else None
    if page:
        mt = page["metrics"]
        header_noindex = "noindex" in case.get("x_robots_tag", "").lower()
        signal.update({
            "body_sha256": hashlib.sha256(html.encode("utf-8")).hexdigest(),
            "body_bytes": len(html.encode("utf-8")),
            "metrics": mt,
            "noindex": page["meta_noindex"] or header_noindex,
            "jsonld_present": page["jsonld_present"],
            "jsonld_valid": page["jsonld_valid"],
            "jsonld_types": page["jsonld_types"],
            "spa_shell_suspected": _tri(mt["body_text_chars"] < SPA_TEXT_MAX and mt["script_count"] >= 1
                                        and mt["root_container_empty"]),
            "image_dominant_suspected": _tri(mt["body_text_chars"] < IMG_TEXT_MAX and mt["img_count"] >= IMG_MIN_COUNT
                                             and mt["img_without_alt_count"] / mt["img_count"] >= IMG_NO_ALT_RATIO),
            # 구조화 데이터에만 있고 화면 글에는 없는 숫자 (화면과 다른 구조화 데이터)
            "jsonld_only_numbers": [n for n in page["jsonld_numbers"]
                                    if n not in set(number_tokens(page["body_text"]))],
        })
    else:
        signal.update({"body_sha256": None, "body_bytes": None, "metrics": None, "noindex": None,
                       "jsonld_present": None, "jsonld_valid": None, "jsonld_types": [],
                       "spa_shell_suspected": "unknown", "image_dominant_suspected": "unknown",
                       "jsonld_only_numbers": []})

    facts = []
    for f in case.get("facts", []):
        row = {"fact_version_id": f["fact_version_id"], "prop_key": f["prop_key"]}
        if page:
            cur, prev = f["value_raw"], f.get("prev_value_raw")
            in_text = value_in_text(cur, page["body_text"])
            in_ld = value_in_text(cur, page["jsonld_text"])
            if prev:
                # 이전 정본 값만 남아 있고 현재 값은 없는 경우 (둘을 나란히 적은 대조 서술은 해당 없음)
                stale_body = value_in_text(prev, page["body_text"]) and not in_text
                stale_ld = value_in_text(prev, page["jsonld_text"]) and not in_ld
                stale = _tri(stale_body or stale_ld)
            else:
                stale_body, stale = False, "unknown"
            row.update({"in_raw_text": _tri(in_text), "in_jsonld": _tri(in_ld),
                        "stale_prev_value_present": stale,
                        "readable_as_text": _tri(in_text or stale_body)})
        else:
            row.update({"in_raw_text": "unknown", "in_jsonld": "unknown",
                        "stale_prev_value_present": "unknown", "readable_as_text": "unknown"})
        facts.append(row)

    cause = to_cause_signal(signal, facts, case.get("observed_capture", "unknown"))
    diagnosis = diagnose_tri(cause, case.get("sample_verdict"))
    return {"page_signal": signal, "fact_results": facts, "cause_signal": cause, "diagnosis": diagnosis}


def _tri(flag):
    return "yes" if flag else "no"


# ---------------------------------------------------------------- 원인 신호 (spec/04)
def to_cause_signal(signal, facts, observed_capture):
    status, err = signal["http_status"], signal["fetch_error"]
    # 1단계: 정본이 가리키는 공식 페이지가 있는가
    if status == 200:
        s1 = "yes"
    elif status in (404, 410):
        s1 = "no"
    else:
        s1 = "unknown"
    # 2단계: 수집 접근이 열려 있는가 — 막는 사유를 함께 남긴다
    s2_reasons = []
    if signal["robots_search_index"] in ("blocked_all", "blocked_selective"):
        s2_reasons.append("robots_search_blocked")
    if signal.get("noindex"):
        s2_reasons.append("noindex")
    if status is not None and status not in (200, 404, 410):
        s2_reasons.append("http_error")
    if signal["spa_shell_suspected"] == "yes":
        s2_reasons.append("js_only_shell")
    if s2_reasons:
        s2 = "no"
    elif status == 200 and signal["robots_search_index"] in ("open", "no_file"):
        s2 = "yes"
    else:
        s2 = "unknown"   # robots 판정 불가, 본문 미수집 등
    # 4단계: 값이 처음 응답의 글자로 읽히는가 (이전 값이 글자로 읽히면 가독성은 통과, 5단계에서 걸린다)
    if not facts or any(f["readable_as_text"] == "unknown" for f in facts):
        s4 = "unknown"
    else:
        s4 = "yes" if all(f["readable_as_text"] == "yes" for f in facts) else "no"
    # 5단계: 이전 정본 값이 공식 페이지에 남아 있지 않은가
    stale = [f["stale_prev_value_present"] for f in facts]
    s5 = "no" if "yes" in stale else ("yes" if stale and all(x == "no" for x in stale) else "unknown")
    return {
        "hasCanonicalWebPage": s1,
        "isCrawlAccessible": s2,
        "crawlBlockReasons": s2_reasons,
        "isCapturedInSearchCandidates": observed_capture,   # 측정 관측에서 온다 (렌즈 1 이 만들지 않는다)
        "isMachineParseableHtmlOrJsonLd": s4,
        "isFreeOfOutdatedConflict": s5,
        "fetchError": err,
    }


STAGES = [
    ("S1_existence", "hasCanonicalWebPage"),
    ("S2_crawl_access", "isCrawlAccessible"),
    ("S3_indexing_discoverability", "isCapturedInSearchCandidates"),
    ("S4_parseability", "isMachineParseableHtmlOrJsonLd"),
    ("S5_conflict_recency", "isFreeOfOutdatedConflict"),
]


def diagnose_tri(cause, sample_verdict=None):
    """ADR-0036: 3값 입력 · 관측 우선. 가장 먼저 'no' 인 단계가 병목이다.
    'unknown' 은 통과로 치지 않고 unknownStages 에 남긴다."""
    notes, unknown = [], []
    captured = cause["isCapturedInSearchCandidates"] == "yes"
    for stage, key in STAGES:
        value = cause[key]
        if stage == "S5_conflict_recency" and sample_verdict == "outdated":
            value = "no"
        if value == "unknown":
            unknown.append(stage)
            continue
        if value == "no":
            if stage == "S2_crawl_access" and captured:
                # 선언은 닫혀 있으나 검색 후보에는 잡혔다 → 2단계를 병목으로 보지 않는다
                notes.append("s2_declared_block_but_captured")
                continue
            return _result(stage, unknown, notes)
    return _result("S6_model_internal", unknown, notes)


def _result(stage, unknown, notes):
    order = [s for s, _ in STAGES] + ["S6_model_internal"]
    earlier_unknown = [u for u in unknown if order.index(u) < order.index(stage)]
    if not earlier_unknown:
        basis = "observed"
    elif stage == "S6_model_internal":
        basis = "undetermined"      # 확인 못 한 단계가 있는데 '모델 내부'로 단정하지 않는다
    else:
        basis = "partly_assumed"
    return {
        "diagnosisStage": stage,
        "diagnosisBasis": basis,
        "unknownStages": earlier_unknown,
        "notes": notes,
    }


# ---------------------------------------------------------------- 처방 실행물 검사 (spec/05)
def artifact_numbers_outside_ledger(artifact_text, ledger_values):
    """실행물에 나온 숫자 가운데 정본 대장에 없는 것. 비어 있어야 통과한다."""
    allowed = set()
    for v in ledger_values:
        allowed.update(number_tokens(v))
    return [n for n in number_tokens(artifact_text) if n not in allowed]


def run_case(case_dir):
    d = pathlib.Path(case_dir)
    case = json.loads((d / "case.json").read_text(encoding="utf-8"))
    html = (d / "input.html").read_text(encoding="utf-8") if (d / "input.html").exists() else ""
    robots = (d / "robots.txt").read_text(encoding="utf-8") if (d / "robots.txt").exists() else None
    return collect(case, html, robots)


if __name__ == "__main__":
    if len(sys.argv) != 2:
        print(__doc__)
        sys.exit(2)
    print(json.dumps(run_case(sys.argv[1]), ensure_ascii=False, indent=2))
