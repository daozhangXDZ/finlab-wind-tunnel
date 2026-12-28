// This module only reads the 21 Metal training summaries. Validation is separate.
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import {CASES} from '../src/field.js';
import {schema} from '../src/model.js';
import {exportOnnx} from './onnx.mjs';

export const training=CASES.map(layout=>[1,2,3].map(speed=>{
  const id=layout+'-'+speed;
  const c=JSON.parse(readFileSync(new URL('../public/data/'+id+'.json',import.meta.url)));
  assert(c.id===id&&c.mode+c.pitch===layout&&c.speed===speed&&c.res===2&&!c.backend);
  assert(c.steps===14400&&c.samples===676&&c.massErr<.04&&Math.abs(c.energyErr)<.025&&c.cgResidual<1e-4);
  assert(c.dp>0&&c.rise>0);
  return c;
}));

const x=[1,2,3].map(u=>Math.log(u/2));
const mean=v=>v.reduce((a,b)=>a+b,0)/v.length;
function line(y){
  const mx=mean(x),my=mean(y);
  const slope=mean(x.map((t,i)=>(t-mx)*(y[i]-my)))/mean(x.map(t=>(t-mx)**2));
  return [my-slope*mx,slope];
}
const logR=training.map(group=>group.map(c=>Math.log(c.rise/100)));
// With the same three speeds in each group, pooled least squares gives the
// average second divided difference. Each layout retains its own intercept/slope.
const curvature=mean(logR.map(([a,b,c])=>((c-b)/x[2]-(a-b)/x[0])/(x[2]-x[0])));
const layouts=training.map((group,i)=>{
  const [logR2,b]=line(logR[i].map((y,j)=>y-curvature*x[j]**2));
  const [logP2,d]=line(group.map(c=>Math.log(c.dp)));
  assert(d>0&&x.every(t=>b+2*curvature*t<0),'non-monotone response');
  const {mode,pitch}=group[0];
  return {mode,pitch,R2:Math.exp(logR2),b,P2:Math.exp(logP2),d};
});
const model={version:'finlab-fins/v1',schema:schema.version,meshMm:.5,speedRange:[1,3],curvature,layouts};
const bytes=exportOnnx(model);
writeFileSync(new URL('./fins.json',import.meta.url),JSON.stringify(model,null,2)+'\n');
writeFileSync(new URL('./fins.onnx',import.meta.url),bytes);
console.log('Fitted 29 parameters from 21 paired training cases. ONNX bytes',bytes.length);
console.table(layouts);
