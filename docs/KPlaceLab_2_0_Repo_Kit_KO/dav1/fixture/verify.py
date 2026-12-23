import json,hashlib,copy
from pathlib import Path
d=Path(__file__).parent
def read(n):return json.loads((d/(n+'.json')).read_text(encoding='utf8'))
def sha(b):return hashlib.sha256(b).hexdigest()
p,e,v=map(read,['plan','events','verdicts'])
def req(b):
 if not b:raise ValueError('invalid fixture')
def run(p,e):
 req(e['planHash']==v['planHash']==sha((d/'plan.json').read_bytes()))
 slots={s['slot']:s for s in p['slots']}
 req(len(slots)==len(p['slots'])==8)
 got={};seen={}
 for a in e['events']:
  i=a['slot'];k=(i,a['attempt'])
  req(i in slots and seen.get(k,a)==a)
  if k in seen:continue
  seen[k]=a
  if not a['adopted']:continue
  req(i not in got and a['status'] in ['answer','decline'])
  req(a['sentHash']==slots[i]['questionHash']==sha(slots[i]['question'].encode()))
  req(a['evidenceRef']=='mock/'+i+'.txt')
  b=(d/a['evidenceRef']).read_bytes();req(sha(b)==a['evidenceHash'])
  got[i]=(k[1],b.decode().split()[:3])
 req(len(seen)==9 and len(got)==7)
 expected={}
 for i,(a,t) in got.items():
  for code,target,ok in [('02','A','A' in t),('03','A',t[0]=='A'),('04','ANY_ROOKIE','E' in t)]:
   expected[i,a,code,target]='pass' if ok else 'fail'
 req(len(v['verdicts'])==len(expected) and expected=={(r['slot'],r['attempt'],r['chart'],r['entity']):r['outcome'] for r in v['verdicts']})
 req([sum(val=='pass' and key[2]==k for key,val in expected.items()) for k in ('02','03','04')]==[5,5,2])
run(p,e)
r=copy.deepcopy(e);r['events'].append(r['events'][1]);run(p,r)
for change in ['duplicate','unadopted','hash','foreign','altered','double']:
 q,r=copy.deepcopy((p,e));x=r['events'][1]
 if change=='duplicate':q['slots'].append(q['slots'][0])
 if change=='unadopted':x['adopted']=False
 if change=='hash':x['evidenceHash']='0'*64
 if change=='foreign':x['slot']='s99'
 if change=='altered':r['events'].append(dict(x,reason='different'))
 if change=='double':r['events'].append(dict(x,attempt=3))
 try:run(q,r)
 except ValueError:continue
 else:raise RuntimeError(change)
print('PASS mock only | 8 planned 9 attempts 7 valid | 5 5 2 | 6 negative controls | release HOLD')
