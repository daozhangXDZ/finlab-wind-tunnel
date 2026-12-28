import {readFileSync} from 'node:fs';
import {designs,estimate} from '../src/surrogate.js';
import {chromium} from 'playwright-core';
import path from 'node:path';
import assert from 'node:assert/strict';
const bytes=readFileSync('../web/fins.onnx');
assert.deepEqual(bytes,readFileSync('./fins.onnx'));
const valid=designs.flatMap(c=>Array.from({length:21},(_,i)=>({...c,speed:1+i/10})));
const invalid=[{res:4},{pitch:5},{speed:0.9},{speed:3.1}].map(change=>({...valid[0],...change}));
const browser=await chromium.launch({channel:'chrome',headless:true});
try{
  const p=await browser.newPage();
  // Fulfil every request from local test dependencies, including WASM sidecars.
  await p.route('**/*',route=>{
    const name=new URL(route.request().url()).pathname.slice(1);
    if(!name)return route.fulfill({body:'<!doctype html><title>FinLab ONNX test</title>',contentType:'text/html'});
    if(name==='model.js')return route.fulfill({path:path.resolve('../web/model.js'),contentType:'text/javascript'});
    if(!/^ort[\w.-]+\.(mjs|wasm)$/.test(name))return route.abort();
    return route.fulfill({path:path.resolve('node_modules/onnxruntime-web/dist',name),
      contentType:name.endsWith('.wasm')?'application/wasm':'text/javascript'});
  });
  await p.goto('http://localhost/');
  const result=await p.evaluate(async ({bytes,valid,invalid})=>{
    const ort=await import('./ort.wasm.min.mjs');
    const {predict}=await import('./model.js');
    ort.env.wasm.numThreads=1;
    const session=await ort.InferenceSession.create(new Uint8Array(bytes),{executionProviders:['wasm']});
    try{
      const run=c=>predict(session,ort.Tensor,c);
      const rows=[];
      for(const c of valid)rows.push(await run(c));
      for(const c of invalid){
        const rejected=await run(c).then(()=>false,e=>e.message.startsWith('Expected positive'));
        if(!rejected)throw Error('Accepted out-of-domain features');
      }
      return rows;
    }finally{await session.release()}
  },{bytes:Array.from(bytes),valid,invalid});
  for(const [i,c] of valid.entries()){
    const expected=estimate(c);
    for(const key of ['resistance','dp'])assert(Math.abs(result[i][key]/expected[key]-1)<1e-5);
  }
  console.log('ONNX Runtime Web matched 147 predictions and rejected 4 invalid cases in Chrome',browser.version());
}finally{await browser.close()}
