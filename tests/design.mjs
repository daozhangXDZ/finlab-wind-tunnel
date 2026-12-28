import assert from 'node:assert/strict';
import fs from 'node:fs';
import {Field,CASES} from '../src/field.js';
import {template,checkDesign,designData,setupCustom} from '../src/design.js';

const custom=template('plate4');
custom[4]={...custom[4],x:3,l:57.5,h:18.5,w:1.5};
custom[6].h=26;
const dimensions=designData(custom);
assert.equal(dimensions.volume,11*64*24+57.5*18.5*1.5+64*2);
assert.throws(()=>checkDesign([]));
assert.throws(()=>checkDesign([...custom,custom[1]]));
for(const change of [{l:.3},{w:55},{h:27},{x:Infinity},{x:-1}])
  assert.throws(()=>checkDesign([{...custom[0],...change}]));
for(const r of [2,4]){
  const {instance:{exports:w}}=await WebAssembly.instantiate(fs.readFileSync('public/finlab'+(r===4?'-fine':'')+'.wasm'));
  for(const id of CASES){
    const mode=id.slice(0,-1),pitch=+id.slice(-1);
    const n=w.init(['plate','offset','pin'].indexOf(mode),pitch,2);
    const ref=new Uint32Array(w.memory.buffer,w.buffer(0),n).slice();
    const fins=template(id);
    assert.equal(setupCustom(w,fins,2),n);
    const mask=new Uint32Array(w.memory.buffer,w.buffer(0),n);
    assert(Buffer.from(ref.buffer).equals(Buffer.from(mask.buffer,mask.byteOffset,mask.byteLength)),id);
  }
  const n=setupCustom(w,custom,2);
  const field={heights:dimensions.heights,solid:Field.prototype.solid};
  const mask=new Uint32Array(w.memory.buffer,w.buffer(0),n);
  let volume=0;
  for(let z=0;z<48*r;z++)for(let y=0;y<28*r;y++)for(let x=0;x<144*r;x++){
    const k=x+144*r*(y+28*r*z);
    if(mask[k]!==Number(field.solid((x+.5)/r-64,(y+.5)/r,(z+.5)/r-24)))assert.fail('mask '+k);
    volume+=mask[k];
  }
  assert.equal(volume/r**3,dimensions.volume);
  console.log('Design geometry matches all 7 templates, custom field and volume at',1/r,'mm');
}
