import assert from 'node:assert/strict';
import fs from 'node:fs';
import {features,examples,predict} from '../src/model.js';
const meta=JSON.parse(fs.readFileSync('public/data/offset4-2.json'));
assert.deepEqual([...features(meta)],[0,1,0,4,2,.5]);
assert.throws(()=>features({...meta,speed:NaN}));
assert.deepEqual(examples([meta]).rows[0].targets,[meta.rise/100,meta.dp]);
class Tensor{constructor(type,data,dims){Object.assign(this,{type,data,dims})}}
const session={async run({features:x}){
   assert.deepEqual(x.dims,[1,6]);
   assert.deepEqual(x.data,features(meta));
   return {targets:new Tensor('float32',Float32Array.of(.5,20),[1,2])};
}};
assert.deepEqual(await predict(session,Tensor,meta),{source:'prediction',resistance:.5,dp:20});
await assert.rejects(predict({run:()=>({targets:{type:'float32',dims:[1,2],data:[NaN,2]}})},Tensor,meta));
await assert.rejects(predict({run:()=>({targets:{type:'float32',dims:[2,1],data:[.5,2]}})},Tensor,meta));
console.log('Model contract checked with a mock session');

import {designs,estimate,rank} from '../src/surrogate.js';
import {CASES} from '../src/field.js';
assert.deepEqual(designs.map(c=>c.mode+c.pitch),CASES);
for(const design of designs){
  let prev;
  for(let i=10;i<=30;i++){
    const r=estimate({...design,speed:i/10});
    assert(r.dp>0&&r.resistance>0&&r.source==='prediction');
    if(prev)assert(r.dp>prev.dp&&r.resistance<prev.resistance);
    prev=r;
  }
}
for(const change of [{res:4},{speed:NaN},{speed:.9},{speed:3.1},{pitch:5},{mode:'unknown'}])
  assert.throws(()=>estimate({...meta,...change}),RangeError);
const conditions={power:65,ambient:25,speed:2.5,limit:30};
assert.equal(rank({...conditions,limit:0}).winner,undefined);
assert.equal(rank(conditions).winner.pitch,6);
assert.throws(()=>rank({...conditions,speed:2.55}));
for(const limit of [0,2,5,9,15,30,60,200]){
  const best=rank({...conditions,limit,adjust:true}).winner;
  const all=designs.flatMap(d=>Array.from({length:16},(_,i)=>estimate({...d,speed:1+i/10})));
  const eligible=all.filter(r=>r.dp<=limit);
  if(eligible.length)assert.equal(best.resistance,Math.min(...eligible.map(r=>r.resistance)));
  else assert(!best);
}
const held=JSON.parse(fs.readFileSync('models/holdout.json')).cases;
assert.equal(new Set(held.map(c=>c.id)).size,14);
for(const c of held)assert(![1,2,3].includes(c.speed)&&c.res===2);
console.log('Fitted domain, monotonicity, pressure filtering and speed search passed');
