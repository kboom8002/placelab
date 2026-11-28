#!/usr/bin/env python3
"""gap-service 스키마·픽스처·반례 검증 (2020-12). 사용: python3 spec/tools/validate_gap.py"""
import json, sys, pathlib, warnings, re
warnings.filterwarnings("ignore")
HERE = pathlib.Path(__file__).resolve().parents[1]
from jsonschema import Draft202012Validator
from referencing import Registry, Resource
schemas={}
for p in (HERE/"schema").glob("*.schema.json"):
    s=json.loads(p.read_text(encoding="utf-8")); schemas[s["$id"]]=s
reg=Registry().with_resources([(k,Resource.from_contents(v)) for k,v in schemas.items()])
def v_for(name): return Draft202012Validator(next(v for k,v in schemas.items() if k.endswith("/%s.schema.json"%name)), registry=reg)
errs=0
for p in sorted((HERE/"fixtures").glob("*.json")):
    e=list(v_for(p.stem).iter_errors(json.loads(p.read_text(encoding="utf-8")))); print(("OK   " if not e else "FAIL ")+"fixture "+p.stem); errs+=len(e)
    for x in e[:3]: print("     -", x.message[:160])
for p in sorted((HERE/"fixtures/negative").glob("*.json")):
    e=list(v_for(p.stem.split("_")[0]).iter_errors(json.loads(p.read_text(encoding="utf-8")))); ok=len(e)>0
    print(("OK   " if ok else "FAIL ")+"negative "+p.stem+("" if ok else "  (should have failed)")); errs+=0 if ok else 1
banned=["때문에","효과로","덕분에"]
for p in (HERE/"fixtures").glob("*.json"):
    t=p.read_text(encoding="utf-8")
    for b in banned:
        if b in t: print("FAIL banned causal term",b,"in",p.name); errs+=1
print("errors:",errs); sys.exit(1 if errs else 0)
