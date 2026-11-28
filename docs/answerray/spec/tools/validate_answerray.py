#!/usr/bin/env python3
"""answerray 팩 검증: 스키마 · 픽스처 · 반례 · 참조 구현 일치 · 금지어 · 추적표.

사용 (저장소 루트에서):
  python3 docs/answerray/spec/tools/validate_answerray.py
필요: jsonschema (3.2 이상이면 된다)
"""
import csv
import json
import pathlib
import re
import sys

HERE = pathlib.Path(__file__).resolve().parents[1]      # spec/
PACK = HERE.parent                                      # docs/answerray/
sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
import reference_lens1 as ref  # noqa: E402

try:
    import jsonschema
except ImportError:
    print("jsonschema 가 없습니다: pip install jsonschema")
    sys.exit(2)
# 스키마는 Draft-07 에도 있는 키워드만 쓴다. 오래된 jsonschema(3.x)에서도 돈다.
Draft202012Validator = getattr(jsonschema, "Draft202012Validator", jsonschema.Draft7Validator)

errs = 0


def fail(msg):
    global errs
    errs += 1
    print("FAIL " + msg)


def ok(msg):
    print("OK   " + msg)


def load(path):
    return json.loads(path.read_text(encoding="utf-8"))


validators = {p.name.split(".")[0]: Draft202012Validator(load(p)) for p in sorted((HERE / "schema").glob("*.schema.json"))}
PARTS = [("page_signal", "PageSignal"), ("cause_signal", "CauseSignalTri"), ("diagnosis", "Diagnosis")]

# 1) 사례: 기대값이 스키마를 지키고, 참조 구현의 출력과 같은가
for d in sorted((HERE / "fixtures" / "cases").iterdir()):
    expected = load(d / "expected.json")
    problems = []
    for key, schema in PARTS:
        problems += [f"{schema}: {e.message[:120]}" for e in validators[schema].iter_errors(expected[key])]
    for row in expected["fact_results"]:
        problems += [f"FactResult: {e.message[:120]}" for e in validators["FactResult"].iter_errors(row)]
    if ref.run_case(d) != expected:
        problems.append("참조 구현의 출력이 expected.json 과 다릅니다 (규칙이나 기대값 중 하나가 바뀜)")
    if problems:
        fail(f"case {d.name}")
        for p in problems[:4]:
            print("     - " + p)
    else:
        ok(f"case {d.name}")

# 2) 반례: 반드시 스키마에서 걸려야 한다
for p in sorted((HERE / "fixtures" / "negative").glob("*.json")):
    schema = p.stem.split("_")[0]
    if list(validators[schema].iter_errors(load(p))):
        ok(f"negative {p.stem}")
    else:
        fail(f"negative {p.stem}  (걸려야 하는데 통과함)")

# 3) 수집 전에 거절해야 하는 사례
for d in sorted((HERE / "fixtures" / "negative_cases").iterdir()):
    case = load(d / "case.json")
    try:
        ref.collect(case, "", None)
        fail(f"negative_case {d.name}  (거절해야 하는데 수집함)")
    except ValueError as e:
        if case["expect_error"] in str(e):
            ok(f"negative_case {d.name}")
        else:
            fail(f"negative_case {d.name}  (다른 사유: {e})")

# 4) robots.txt 해석
for c in load(HERE / "fixtures" / "robots" / "cases.json"):
    groups, _ = ref.parse_robots(c["robots_txt"])
    bad = [k for k in c["checks"] if ref.is_allowed(groups, k["ua"], k["path"]) != k["allowed"]]
    (fail if bad else ok)(f"robots {c['name']}" + (f"  {bad}" if bad else ""))

# 5) 처방 실행물: 확인된 정본에 없는 숫자가 0 이어야 한다
art = HERE / "fixtures" / "artifacts"
ledger = load(art / "ledger.json")
allowed = []
for f in ledger:
    if f["confirm_level"] != "unreviewed":
        allowed += [f["value_raw"], f["valid_from"], f.get("confirmed_at") or ""]
for p in sorted(art.glob("*.html")):
    extra = ref.artifact_numbers_outside_ledger(p.read_text(encoding="utf-8"), allowed)
    (fail if extra else ok)(f"artifact {p.name}" + (f"  정본에 없는 숫자 {extra}" if extra else ""))
for p in sorted((art / "negative").glob("*.html")):
    extra = ref.artifact_numbers_outside_ledger(p.read_text(encoding="utf-8"), allowed)
    (ok if extra else fail)(f"artifact negative {p.name}" + ("" if extra else "  (걸려야 하는데 통과함)"))

# 6) 금지어·금지 키
banned = load(HERE / "policy" / "banned_terms.json")
copy = load(HERE / "copy" / "ui_copy.ko.json")
copy_terms = banned["repo_forbidden"] + banned["maps_extra"] + banned["answerray_extra"] + banned["service_names_masked"]
hits = [(k, t) for k, v in copy.items() for t in copy_terms if t in v]
(fail if hits else ok)("ui_copy 금지어" + (f"  {hits}" if hits else ""))
art_terms = banned["repo_forbidden"] + banned["maps_extra"] + banned["answerray_extra"]
hits = [(p.name, t) for p in art.glob("*.*") if p.suffix in (".html", ".txt") for t in art_terms
        if t in p.read_text(encoding="utf-8")]
(fail if hits else ok)("실행물 금지어" + (f"  {hits}" if hits else ""))
schema_text = "".join(p.read_text(encoding="utf-8") for p in (HERE / "schema").glob("*.json"))
hits = [k for k in banned["forbidden_keys"] if re.search(r'"%s"\s*:' % re.escape(k), schema_text)]
(fail if hits else ok)("스키마 금지 키" + (f"  {hits}" if hits else ""))

# 7) 추적표: 가리키는 작업 묶음·ADR·게이트가 실제로 있는가
gates_text = (HERE / "07_TESTS_GATES.md").read_text(encoding="utf-8")
with (PACK / "traceability" / "answerray_requirements.csv").open(encoding="utf-8") as fh:
    rows = list(csv.DictReader(fh))
for r in rows:
    problems = []
    if not (PACK / "workpacks" / f"{r['작업팩']}.md").exists():
        problems.append("작업팩 문서 없음")
    for adr in re.findall(r"ADR-(00\d\d)", r["근거"]):
        if int(adr) >= 34 and not list((PACK / "adr").glob(f"{adr}-*.md")):
            problems.append(f"ADR-{adr} 문서 없음")
    if r["게이트"] not in gates_text:
        problems.append(f"게이트 {r['게이트']} 가 spec/07 에 없음")
    (fail if problems else ok)(f"trace {r['REQ']}" + (f"  {problems}" if problems else ""))
ids = [r["REQ"] for r in rows]
if len(ids) != len(set(ids)):
    fail("추적표에 중복 REQ")

print("errors:", errs)
sys.exit(1 if errs else 0)
