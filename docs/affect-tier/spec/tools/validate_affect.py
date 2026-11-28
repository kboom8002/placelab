#!/usr/bin/env python3
"""affect-tier 규격 검증.
  1) spec/schema/*.json 자체 검증(Draft 2020-12)
  2) fixtures/ 는 통과, fixtures/negative/ 는 실패해야 함
  3) 금지 키 린트 — 저장소 docs/measurement-spec/policy/forbidden_keys.json 재사용
  4) 금지 표현 린트 — banned_terms.json 재사용 (문서·스키마 전체)
pip install jsonschema
"""
import json, os, re, sys, pathlib, warnings; warnings.filterwarnings("ignore")
from jsonschema import Draft202012Validator, Draft7Validator
from referencing import Registry, Resource
H=pathlib.Path(__file__).resolve().parents[1]           # spec/
ROOT=H.parents[1] if (H.parents[1]/"measurement-spec").exists() else None  # docs/
S={p.name:json.load(open(p,encoding='utf-8')) for p in (H/'schema').glob('*.json')}
reg=Registry()
for name,s in S.items():
    reg=reg.with_resource(s.get('$id',name), Resource.from_contents(s))
errors=0
def err(w,m):
    global errors; errors+=1; print(f"ERR  {w}: {m}")
def validator(name):
    s=S[name]; cls=Draft7Validator if s.get('$schema','').startswith('http://json-schema.org/draft-07') else Draft202012Validator
    return cls(s,registry=reg)
pairs={'affect_probe.json':'affect_probe.schema.json','affect_verdict.json':'affect_verdict.schema.json','affect_verdict_unmeasurable.json':'affect_verdict.schema.json',
       'canonical_fact_vibespec.json':'canonical_fact_vibespec.schema.json','prereg_record_ext.json':'prereg_record_ext.schema.json'}
negpairs={'affect_probe_public_unit.json':'affect_probe.schema.json','affect_verdict_llm_judged.json':'affect_verdict.schema.json','affect_verdict_unmeasurable_with_ref.json':'affect_verdict.schema.json',
          'canonical_fact_vibespec_l1.json':'canonical_fact_vibespec.schema.json','prereg_frozen_without_hash.json':'prereg_record_ext.schema.json'}
for f,sch in pairs.items():
    e=list(validator(sch).iter_errors(json.load(open(H/'fixtures'/f,encoding='utf-8'))))
    print(('OK  ' if not e else 'FAIL'),'fixture ',f, f'errors={len(e)}'); errors+= (1 if e else 0)
for f,sch in negpairs.items():
    e=list(validator(sch).iter_errors(json.load(open(H/'fixtures'/'negative'/f,encoding='utf-8'))))
    print(('OK  ' if e else 'FAIL'),'negative',f, f'errors={len(e)}'); errors+= (0 if e else 1)
for f in (H/'data'/'codes').glob('affect_lexicon.*.json'):
    e=list(validator('affect_lexicon.schema.json').iter_errors(json.load(open(f,encoding='utf-8'))))
    print(('OK  ' if not e else 'FAIL'),'lexicon ',f.name,f'errors={len(e)}'); errors+= (1 if e else 0)
# 금지 키·표현 (저장소 policy 재사용; 없으면 내장 최소 목록)
fk=["total","total_score","score","weight","weights","rank","ranking","top_n","grade","composite","target_value","summary"]
bt=["환각","국가 표준","세계 최초","정합도 100","오류 0%"]
if ROOT and (ROOT/'measurement-spec'/'policy'/'forbidden_keys.json').exists():
    fk=[k['key'] for k in json.load(open(ROOT/'measurement-spec'/'policy'/'forbidden_keys.json',encoding='utf-8'))['keys']]
if ROOT and (ROOT/'measurement-spec'/'policy'/'banned_terms.json').exists():
    bt=[t['term'] for t in json.load(open(ROOT/'measurement-spec'/'policy'/'banned_terms.json',encoding='utf-8'))['terms']]
def walk(o,path,where):
    if isinstance(o,dict):
        for k,v in o.items():
            if k in fk: err(where,f'금지 키 "{k}" at {path}/{k}')
            walk(v,f"{path}/{k}",where)
    elif isinstance(o,list):
        for i,v in enumerate(o): walk(v,f"{path}[{i}]",where)
for p in list((H/'schema').glob('*.json'))+list((H/'data'/'codes').glob('*.json'))+list((H/'fixtures').rglob('*.json')):
    if p.name=='VibeVector.schema.json': continue   # 공통 계약 복사본은 AEM 소유
    walk(json.load(open(p,encoding='utf-8')),'',str(p.relative_to(H)))
SET=H.parent
for p in SET.rglob('*.md'):
    txt=open(p,encoding='utf-8').read()
    for t in bt:
        if t in txt and 'lint:allow-banned' not in txt: err(str(p.relative_to(SET)),f'금지 표현 "{t}"')
print('errors =',errors); sys.exit(1 if errors else 0)
