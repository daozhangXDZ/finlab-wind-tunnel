import assert from 'node:assert/strict';
import {chromium} from 'playwright-core';
import fs from 'node:fs';
import {CASES} from '../src/field.js';
const url=process.env.URL||'http://127.0.0.1:4178/';
const browser=await chromium.launch({channel:'chrome',headless:true,args:['--enable-gpu','--ignore-gpu-blocklist']});
const fine=process.argv.includes('--fine');
const report={browser:browser.version(),duct:{},cases:[]};
try{
  const p=await browser.newPage();
  await p.goto(new URL('data/plate4-2.json',url).href);
  // Launch the real module worker with no rendering work in the foreground.
  const compute=(input)=>p.evaluate(({input,url})=>new Promise((resolve,reject)=>{
    const worker=new Worker(new URL('solver-worker.js',url),{type:'module'});
    const timer=setTimeout(()=>{worker.terminate();reject(Error('solver timeout'))},input.res===4?1800000:300000);
    worker.onerror=e=>reject(Error(e.message));
    worker.onmessage=({data})=>{
      if(data.type==='progress'){
        if(input.res===4&&(data.step%1600===0||data.stage==='heat'))console.log('fine',JSON.stringify(data));
        return;
      }
      worker.terminate();clearTimeout(timer);
      if(data.type==='error')reject(Error(data.message));
      else if(data.type==='duct')resolve(data.gradient);
      else{
        const a=new Int16Array(data.data);
        let maxT=0;
        for(let i=8;i<data.meta.cells*9;i+=9)maxT=Math.max(maxT,a[i]);
        for(let i=data.meta.cells*9;i<a.length;i++)maxT=Math.max(maxT,a[i]);
        resolve({...data.meta,bytes:a.byteLength,maxT});
      }
    };
    worker.postMessage(input);
  }),{url,input});
  for(const backend of ['cpu','gpu']){
    const gradient=await compute({mode:'duct',pitch:0,speed:0.1,backend});
    assert(Math.abs(gradient/1.1846733-1)<.002);
    report.duct[backend]=gradient;
    console.log('duct',backend,gradient);
  }
  p.on('console',m=>console.log(m.text()));
  const cases=fine?['plate4-2x']:process.argv.includes('--all')?CASES.flatMap(k=>[2,1,3].map(u=>k+'-'+u)):['plate4-2','offset4-2','pin6-2','plate3-3','plate8-1'];
  for(const id of cases){
    const c=JSON.parse(fs.readFileSync('public/data/'+id+'.json'));
    const r=await compute(c);
    assert.equal(r.id,id);
    assert.equal(r.bytes,28311552*(c.res/2)**3);
    assert.equal(r.samples,c.samples);
    assert.equal(r.steps,c.steps);
    assert(Math.abs(r.maxT/100-r.rise)<.0051);
    assert(r.massErr<.04 && Math.abs(r.energyErr)<.025 && r.cgResidual<1e-4);
    const diff={pressurePct:100*(r.dp/c.dp-1),peakDelta65:(r.rise-c.rise)*.65};
    report.cases.push({...r,...diff});
    console.log(id,r.seconds,diff);
  }
}finally{
  await browser.close();
  fs.writeFileSync('results/'+(fine?'web-fine':process.argv.includes('--all')?'web-all':'web-solver')+'.json',JSON.stringify(report,null,2)+'\n');
}
for(const c of report.cases){
  assert(Math.abs(c.pressurePct)<10 && Math.abs(c.peakDelta65)<3,c.id+' exceeded regression envelope');
}
