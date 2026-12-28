// Independent, off-grid WebGPU runs for evaluating the surrogate.
// No output from this file enters the fit.
import {chromium} from 'playwright-core';
import {CASES} from '../src/field.js';
import {runWorker} from '../tests/run-worker.mjs';
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync,renameSync,existsSync} from 'node:fs';
const url=process.env.URL||'http://127.0.0.1:4178/';
const output='models/holdout.json',partial=output+'.partial';
const browser=await chromium.launch({channel:'chrome',headless:true,args:['--enable-gpu','--ignore-gpu-blocklist']});
try{
  const page=await browser.newPage();
  await page.goto(new URL('data/plate4-2.json',url).href);
  const report=existsSync(partial)?JSON.parse(readFileSync(partial)):{browser:browser.version(),cases:[]};
  assert.equal(report.browser,browser.version());
  for(const speed of [1.5,2.5])for(const layout of CASES){
    const id=layout+'-'+speed;
    if(report.cases.some(c=>c.id===id))continue;
    const r=await runWorker(page,url,{mode:layout.slice(0,-1),pitch:+layout.slice(-1),speed,res:2,backend:'gpu'});
    assert.equal(r.id,id);
    assert.equal(r.bytes,28311552);
    assert.equal(r.samples,676);
    assert.equal(r.steps,14400);
    assert(Math.abs(r.maxT/100-r.rise)<.0051);
    assert(r.massErr<.04 && Math.abs(r.energyErr)<.025 && r.cgResidual<1e-4);
    report.cases.push(r);
    writeFileSync(partial,JSON.stringify(report,null,2)+'\n');
    console.log('Validated',id,report.cases.length,'/ 14');
  }
  assert.equal(report.cases.length,14);
  renameSync(partial,output);
}finally{await browser.close()}
