// Node 24 · run from kplacelab root. Source reads only.
import {pathToFileURL} from 'node:url';
import {resolve} from 'node:path';
const src=p=>import(pathToFileURL(resolve(p)).href);
const {reconcileX03Window:f}=await src('lib/gap-service/x03-reconciler.ts');
const {computeClusterBootstrapCI:g}=await src('lib/jeongdap/stats.ts');
const p={slotId:'a',questionKey:'q',market:'KR',locale:'ko',surfaceId:'mock',track:'natural'};
const e={slotId:'a',track:'natural',terminal:'answer',attempts:1,search:'no',evidenceRef:'mockref',adopted:true,naturalMention:true,targetCited:false,claimSupported:false};
let red=0;
function check(id,fn){try{const [ok,detail]=fn();console.log(ok?'OK':'RED',id,JSON.stringify(detail));if(!ok)red++}catch(err){console.log('REVIEW',id,err.message);red++}}
for(const [k,l,a,n] of [['normal',[p],[e],1],['replay',[p],[e,e],1],['duplicate',[p,p],[e],0],['unadopted',[p],[{...e,adopted:false}],0],['noEvidence',[p],[{...e,evidenceRef:null}],0],['unsupported',[p],[{...e,claimSupported:true}],1]]){
 check(k,()=>{let {T,N,C,Mc}=f(l,a);return [N===n&&Mc<=C,{T,N,C,Mc}]})}
check('same-family',()=>{let r=g(Array.from({length:10},(_,i)=>({clusterId:'same',outcomes:[1,2,3].map(()=>i<5)})));return [!r.meetsMinCellSize,r]});
check('empty',()=>{let r=g([]);return [r.point===null,r]});
let out=g([{clusterId:'q1',outcomes:Array(9).fill(true).concat(false)},{clusterId:'q2',outcomes:[false]}]);
console.log('Legacy per-call result',out.point,'KPL2 equal-family target',0.45);
console.log('REVIEW REQUIRED',red);process.exitCode=red?1:0;
