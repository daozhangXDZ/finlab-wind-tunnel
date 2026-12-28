// Keep holdout measurements and baseline evaluation out of fit.mjs.
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import {estimate,rank} from '../src/surrogate.js';
import {CASES} from '../src/field.js';
import {draw} from './figure.mjs';
const read=f=>JSON.parse(readFileSync(f));
const speeds=[1.5,2.5],budgets=[5,9,15,30,60],power=65,ambient=25;
const held=read('models/holdout.json').cases;
assert.equal(held.length,CASES.length*speeds.length);
const samples=speeds.flatMap(speed=>CASES.map(layout=>{
  const id=layout+'-'+speed,ref=held.find(c=>c.id===id);
  assert(ref&&ref.mode+ref.pitch===layout&&ref.speed===speed&&ref.res===2&&ref.backend==='gpu');
  assert(ref.steps===14400&&ref.samples===676&&ref.massErr<.04&&Math.abs(ref.energyErr)<.025&&ref.cgResidual<1e-4);
  const [lo,hi]=[Math.floor(speed),Math.ceil(speed)].map(s=>read('public/data/'+layout+'-'+s+'.json'));
  // Both held-out speeds are exactly halfway between adjacent knots.
  const linear={resistance:(lo.rise+hi.rise)/200,dp:(lo.dp+hi.dp)/2};
  const fit=estimate(ref);
  return {id,speed,layout,peak:ambient+power*ref.rise/100,dp:ref.dp,
    fitT:ambient+power*fit.resistance,fitP:fit.dp,linearT:ambient+power*linear.resistance,linearP:linear.dp};
}));
const mean=arr=>arr.reduce((a,b)=>a+b,0)/arr.length;
function score(method){
  const temp=samples.map(r=>Math.abs(r[method+'T']-r.peak));
  const pressure=samples.map(r=>Math.abs(r[method+'P']/r.dp-1)*100);
  return {maeC:mean(temp),maxC:Math.max(...temp),mapePaPercent:mean(pressure),maxPaPercent:Math.max(...pressure)};
}
function compare(speed,limit){
  const select=(p,t)=>samples.filter(c=>c.speed===speed&&c[p]<=limit).sort((a,b)=>a[t]-b[t])[0]?.layout??null;
  const winner=rank({speed,power,ambient,limit}).winner;
  const fit=winner?winner.mode+winner.pitch:null;
  assert.equal(fit,select('fitP','fitT'));
  const actual=select('dp','peak'),linear=select('linearP','linearT');
  const violation=!!fit&&samples.find(c=>c.layout===fit&&c.speed===speed).dp>limit;
  return {speed,limit,actual,fit,linear,violation};
}
const picks=speeds.flatMap(speed=>budgets.map(limit=>compare(speed,limit)));
// Exploratory sweep on the same two holdout curves. Consecutive budgets are
// dependent and must never be counted as additional independent observations.
const sweep=speeds.map(speed=>{
  const rows=Array.from({length:601},(_,i)=>compare(speed,i/10));
  return {speed,count:rows.length,mismatches:rows.filter(r=>r.fit!==r.actual).length,
    violations:rows.filter(r=>r.violation).length,linearMismatches:rows.filter(r=>r.linear!==r.actual).length};
});
const summary={power,ambient,speeds,samples:samples.length,fit:score('fit'),linear:score('linear'),
  correct:picks.filter(p=>p.fit===p.actual).length,violations:picks.filter(p=>p.violation).length,
  linearCorrect:picks.filter(p=>p.linear===p.actual).length,picks,sweep};
const save=(f,data)=>{
  if(process.argv.includes('--check'))assert.equal(readFileSync(f,'utf8'),data,'stale '+f);
  else writeFileSync(f,data);
};
save('models/validation.json',JSON.stringify(summary,(key,v)=>typeof v==='number'?+v.toFixed(6):v,2)+'\n');
save('docs/data/surrogate.csv',['case,speed_m_s,webgpu_C,model_C,linear_C,webgpu_Pa,model_Pa,linear_Pa',
  ...samples.map(r=>[r.id,r.speed,...[r.peak,r.fitT,r.linearT,r.dp,r.fitP,r.linearP].map(v=>v.toFixed(6))].join(','))].join('\n')+'\n');
save('docs/figures/surrogate.svg',draw(samples,summary));
console.log(summary.fit,summary.linear,summary.correct,'/',picks.length);
if(!process.argv.includes('--check'))console.table(picks);
