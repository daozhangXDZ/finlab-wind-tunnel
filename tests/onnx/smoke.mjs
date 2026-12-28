// Real browser session, synthetic Gather graph. It selects two inputs to verify
// ordering and shapes. No fitted parameters or numerical predictions.
import {chromium} from 'playwright-core';
import proto from 'onnx-proto';
import path from 'node:path';
import assert from 'node:assert/strict';
const {onnx}=proto;
const tensor=(name,width)=>({name,type:{tensorType:{elemType:onnx.TensorProto.DataType.FLOAT,
  shape:{dim:[{dimValue:1},{dimValue:width}]}}}});
const model=onnx.ModelProto.create({
  irVersion:8,opsetImport:[{domain:'',version:13}],
  graph:{
    name:'finlab-contract',
    input:[tensor('features',6)],output:[tensor('targets',2)],
    initializer:[{name:'indices',dims:[2],dataType:onnx.TensorProto.DataType.INT64,int64Data:[3,4]}],
    node:[{opType:'Gather',input:['features','indices'],output:['targets'],
      attribute:[{name:'axis',type:onnx.AttributeProto.AttributeType.INT,i:1}]}]
  }
});
assert.equal(onnx.ModelProto.verify(model),null);
const bytes=onnx.ModelProto.encode(model).finish();
const browser=await chromium.launch({channel:'chrome',headless:true});
try{
  const p=await browser.newPage();
  // Fulfil every request from local test dependencies, including WASM sidecars.
  await p.route('**/*',route=>{
    const name=new URL(route.request().url()).pathname.slice(1);
    if(!name)return route.fulfill({body:'<!doctype html><title>FinLab ONNX test</title>',contentType:'text/html'});
    if(name==='model.js')return route.fulfill({path:path.resolve('../../web/model.js'),contentType:'text/javascript'});
    if(!/^ort[\w.-]+\.(mjs|wasm)$/.test(name))return route.abort();
    return route.fulfill({path:path.resolve('node_modules/onnxruntime-web/dist',name),
      contentType:name.endsWith('.wasm')?'application/wasm':'text/javascript'});
  });
  await p.goto('http://localhost/');
  const result=await p.evaluate(async bytes=>{
    const ort=await import('./ort.wasm.min.mjs');
    const {predict}=await import('./model.js');
    ort.env.wasm.numThreads=1;
    const session=await ort.InferenceSession.create(new Uint8Array(bytes),{executionProviders:['wasm']});
    try{return await predict(session,ort.Tensor,{mode:'offset',pitch:6,speed:1.75,res:4})}
    finally{await session.release()}
  },Array.from(bytes));
  assert.deepEqual(result,{source:'prediction',resistance:6,dp:1.75});
  console.log('ONNX Runtime Web Gather smoke passed in Chrome',browser.version());
}finally{await browser.close()}
