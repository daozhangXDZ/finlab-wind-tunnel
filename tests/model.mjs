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
