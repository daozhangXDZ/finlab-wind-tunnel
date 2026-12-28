import assert from 'node:assert/strict';
import fs from 'node:fs';
import {CASES,Field} from '../src/field.js';

// Both meshes have vertically extruded solid footprints. Check every XZ cell
// against the same continuous point query used by the 3D viewer's probes.
for(const res of [2,4]){
  const file=res===2?'finlab.wasm':'finlab-fine.wasm';
  const {instance:{exports:w}}=await WebAssembly.instantiate(fs.readFileSync('public/'+file));
  assert.equal(w.step_count(),7200*res);
  assert.equal(w.init(1,8,2),0);
  assert.equal(w.init(0,4,3.1),0);
  assert.equal(w.init(0,4,NaN),0);
  for(const id of CASES){
    const mode=id.slice(0,-1),pitch=+id.slice(-1);
    const n=w.init(['plate','offset','pin'].indexOf(mode),pitch,1.7);
    assert.equal(n,144*28*48*res**3);
    const s=new Uint32Array(w.memory.buffer,w.buffer(0),n);
    const field={info:{mode,pitch}};
    for(let x=0;x<144*res;x++)for(let z=0;z<48*res;z++){
      const on=Number(Field.prototype.solid.call(field,(x+.5)/res-64,.25,(z+.5)/res-24));
      for(let y=0;y<28*res;y++){
        const i=x+144*res*(y+28*res*z);
        if(s[i]!== (y<24*res?on:0))assert.fail(id+' mask mismatch at '+[x,y,z].join(','));
      }
    }
  }
  console.log(file,'all seven voxel masks agree with Field.solid');
}
