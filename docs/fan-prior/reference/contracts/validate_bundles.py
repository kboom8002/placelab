#!/usr/bin/env python3
"""페르소나 루프 묶음 검증기 (v0.1).

쓰는 법
  python3 validate_bundles.py <파일...>          묶음 파일을 검사한다. 하나라도 틀리면 종료 코드 1.
  python3 validate_bundles.py --fix-hash <파일...> payload_sha256 을 다시 계산해 파일에 써 넣는다.
  python3 validate_bundles.py --self-test          examples/ 의 valid_* 는 통과, invalid_* 는 거부되는지 본다.

스키마 검사(jsonschema 가 있으면)와, 스키마로 적을 수 없는 규칙 여섯 가지를 함께 본다.
"""
import hashlib
import json
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
SCHEMA_PATH = HERE / "persona_loop_bundles.v0.1.schema.json"

# 묶음 어디에도 나오면 안 되는 키. 사람을 바로 알아볼 수 있는 정보다.
FORBIDDEN_KEYS = {
    "email", "phone", "name", "real_name", "nickname", "handle", "username",
    "account_id", "user_id", "ip", "ip_address", "device_id", "address",
}
PERSONAL_KINDS = {"behavior_rows", "note_text", "ratings"}


def payload_hash(payload):
    canon = json.dumps(payload, sort_keys=True, separators=(",", ":"), ensure_ascii=False)
    return hashlib.sha256(canon.encode("utf-8")).hexdigest()


def walk_keys(node, path=""):
    if isinstance(node, dict):
        for k, v in node.items():
            yield k, f"{path}/{k}"
            yield from walk_keys(v, f"{path}/{k}")
    elif isinstance(node, list):
        for i, v in enumerate(node):
            yield from walk_keys(v, f"{path}/{i}")


def extra_rules(doc):
    errs = []
    kind = doc.get("bundle_kind")
    header = doc.get("header", {}) or {}
    payload = doc.get("payload", {}) or {}

    # R1 내용 해시
    if header.get("payload_sha256") != payload_hash(payload):
        errs.append("R1 payload_sha256 이 payload 와 맞지 않는다")

    # R2 금지 키
    for key, where in walk_keys(payload):
        if key.lower() in FORBIDDEN_KEYS:
            errs.append(f"R2 금지 키 '{key}' 가 있다: {where}")

    # R3 그때 이용할 수 있었던 시각은 일어난 시각보다 앞설 수 없다 (ISO 문자열 비교, 같은 시간대 전제)
    a, t = header.get("available_at"), header.get("occurred_to")
    if isinstance(a, str) and isinstance(t, str) and a < t:
        errs.append("R3 available_at 이 occurred_to 보다 앞선다")

    # R4 노트는 분석 사용을 켠 뒤에 쓴 글만
    if kind == "note_text":
        for i, n in enumerate(payload.get("notes", [])):
            if str(n.get("written_at", "")) < str(n.get("opt_in_at", "")):
                errs.append(f"R4 notes[{i}] 는 분석 사용을 켜기 전에 쓴 글이다")
        if "note" not in header.get("consent_scope", []):
            errs.append("R4 note_text 묶음의 consent_scope 에 note 가 없다")

    # R5 D-MOMENT 밖으로 나가는 발행 묶음에는 개인 단위 값이 없어야 한다
    if kind == "persona_release" and payload.get("audience") != "dmoment" and payload.get("memberships"):
        errs.append("R5 audience 가 dmoment 가 아닌데 memberships 가 들어 있다")

    # R6 개인 단위 묶음은 개인정보 표시와 가명 키 버전을 가져야 한다
    if kind in PERSONAL_KINDS:
        if header.get("contains_personal_data") is not True:
            errs.append("R6 개인 단위 묶음인데 contains_personal_data 가 true 가 아니다")
        if not header.get("pseudonym_key_version"):
            errs.append("R6 개인 단위 묶음인데 pseudonym_key_version 이 없다")

    # R7 초안 묶음은 합성 표시를 달고, 사실이 어긋난 초안은 원어민 확인 통과가 될 수 없다
    if kind == "draft_set":
        if header.get("data_origin") != "simulated":
            errs.append("R7 draft_set 의 data_origin 이 simulated 가 아니다")
        for i, dr in enumerate(payload.get("drafts", []) or []):
            flags = {f.get("type") for f in (dr.get("panel_flags") or [])}
            if "fact_drift" in flags and dr.get("native_review") == "passed":
                errs.append(f"R7 drafts[{i}] 는 사실이 어긋났다는 표시가 있는데 확인 통과로 적혀 있다")

    # R8 화면 검사 묶음: 본 것(usability)과 예측한 것(affect)을 섞지 않는다
    if kind == "ux_findings":
        if header.get("data_origin") != "simulated":
            errs.append("R8 ux_findings 의 data_origin 이 simulated 가 아니다")
        for i, f in enumerate(payload.get("findings", []) or []):
            if f.get("kind") == "affect":
                if not f.get("axis") or not f.get("distribution") or (f.get("n_draws") or 0) < 3:
                    errs.append(f"R8 findings[{i}] 감성 예측은 축, 분포, 3회 이상 반복이 있어야 한다")
                if not f.get("affect_source"):
                    errs.append(f"R8 findings[{i}] 감성값에 출처(affect_source)가 없다")
                if f.get("affect_source") == "model_calibrated" and not f.get("model_version"):
                    errs.append(f"R8 findings[{i}] 모형으로 보정한 감성값에 모형 버전이 없다")
            elif f.get("kind") == "usability":
                if not f.get("observed") or not f.get("category"):
                    errs.append(f"R8 findings[{i}] 사용성 관찰은 본 내용과 분류가 있어야 한다")
    return errs


def schema_errors(doc):
    try:
        import jsonschema
    except ImportError:
        return ["(jsonschema 가 없어 스키마 검사를 건너뛰었다)"], False
    schema = json.loads(SCHEMA_PATH.read_text(encoding="utf-8"))
    validator = jsonschema.Draft7Validator(schema)
    out = []
    for e in sorted(validator.iter_errors(doc), key=lambda e: list(e.absolute_path)):
        loc = "/".join(str(p) for p in e.absolute_path)
        out.append(f"S {loc}: {e.message[:160]}")
    return out, True


def check(path):
    doc = json.loads(Path(path).read_text(encoding="utf-8"))
    s_errs, ran = schema_errors(doc)
    errs = (s_errs if ran else []) + extra_rules(doc)
    notes = [] if ran else s_errs
    return errs, notes


def fix_hash(path):
    p = Path(path)
    doc = json.loads(p.read_text(encoding="utf-8"))
    doc["header"]["payload_sha256"] = payload_hash(doc["payload"])
    p.write_text(json.dumps(doc, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


def main(argv):
    if "--self-test" in argv:
        bad = 0
        for f in sorted((HERE / "examples").glob("*.json")):
            errs, _ = check(f)
            want_ok = f.name.startswith("valid_")
            ok = (not errs) == want_ok
            bad += 0 if ok else 1
            print(("OK   " if ok else "FAIL ") + f.name + ("" if want_ok else "  -> " + (errs[0] if errs else "거부되지 않았다")))
        return 1 if bad else 0
    fix = "--fix-hash" in argv
    files = [a for a in argv if not a.startswith("--")]
    if not files:
        print(__doc__)
        return 2
    bad = 0
    for f in files:
        if fix:
            fix_hash(f)
            print("hash", f)
            continue
        errs, notes = check(f)
        for n in notes:
            print("note", n)
        if errs:
            bad += 1
            print("FAIL", f)
            for e in errs:
                print("  -", e)
        else:
            print("OK  ", f)
    return 1 if bad else 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
