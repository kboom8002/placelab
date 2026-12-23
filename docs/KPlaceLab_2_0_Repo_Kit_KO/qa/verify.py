from pathlib import Path
import sys,subprocess,hashlib,json,csv
from itertools import product,combinations
from fractions import Fraction as F
root=Path(__file__).resolve().parents[1]
def read(p):return json.loads((root/p).read_text(encoding='utf8'))
def check(v):
 if not v:raise ValueError('reference check failed')
for line in (root/'MANIFEST.sha256').read_text(encoding='utf8').splitlines():
 h,p=line.split('  ',1);check(hashlib.sha256((root/p).read_bytes()).hexdigest()==h)
subprocess.run([sys.executable,str(root/'dav1/fixture/verify.py')],check=True)
r=read('fixtures/packet.json')
if '--schema' in sys.argv:
 import jsonschema
 for n in ('plan','events','verdicts'):jsonschema.validate(read('dav1/fixture/'+n+'.json'),read('dav1/contract/'+n+'.schema.json'))
 jsonschema.validate(r,read('contracts/packet.schema.json'))
check(r['valid']==sum(r[x] for x in ('unknown','ineligible','success','failed'))<=r['planned'])
check(r['estimate']==5/7 and r['decision']=='HOLD')
x=read('fixtures/domain.json')
a,b,c,d=map(set,x['lists'])
check(F(2*(len(a&b)+len(c&d))-sum(len(i&j) for i,j in product([a,b],[c,d])),12)==F(1,3))
choices=list(map(set,combinations(range(7),3)))
m=[[len(i&j) for j in choices] for i in choices]
check(sum(2*(m[i][j]+m[k][l])-m[i][k]-m[i][l]-m[j][k]-m[j][l]>=4 for i,j,k,l in product(range(35),repeat=4))==129290)
bs=[[v[0] for v in a[:3]] for a in x['beauty']]
check(sum('A' in a for a in bs)==2 and sum(a[:1]==['A'] for a in bs)==1)
for a in x['visit']:
 cond=[a['walk']<=a['limit'],not a['stairs'],a['parking'],a['arrival']<a['last']]
 check(('fail' if False in cond else 'pending' if None in cond else 'pass')==a['expected'])
check((F(9,10)+F(0,1))/2==F(45,100))
check(len(read('contracts/domain_metrics.json'))==13)
with (root/'qa/acceptance.csv').open(encoding='utf-8-sig') as f:qa=list(csv.DictReader(f))
print('PASS reference only |',len(qa),'product cases NOT_RUN | no API | HOLD')
