// Serve only the compact bundle, under a subdirectory, without any API.
import {chromium} from 'playwright-core';
import {createServer} from 'node:http';
import fs from 'node:fs';
fs.mkdirSync('results/qa',{recursive:true});
import path from 'node:path';
import {once} from 'node:events';
import assert from 'node:assert/strict';
import {Field,streamlines} from '../src/field.js';
import {profile} from '../src/profile.js';
const requests=[],issues=[];
const server=createServer((req,res)=>{
  const url=new URL(req.url,'http://localhost');
  requests.push(url.pathname);
  const filename=path.resolve('.'+url.pathname+(url.pathname.endsWith('/')?'index.html':''));
  if(!filename.startsWith(path.resolve('web')+path.sep)||!fs.existsSync(filename)){
    res.writeHead(404);res.end();return;
  }
  const mime={'.js':'text/javascript','.wasm':'application/wasm','.html':'text/html','.css':'text/css','.json':'application/json'};
  res.writeHead(200,{'Content-Type':mime[path.extname(filename)]||'application/octet-stream'});
  fs.createReadStream(filename).pipe(res);
});
server.listen(0,'127.0.0.1');await once(server,'listening');
const url='http://127.0.0.1:'+server.address().port+'/web/';
const browser=await chromium.launch({channel:'chrome',headless:true,args:['--enable-gpu','--ignore-gpu-blocklist']});
try{
  const p=await browser.newPage({viewport:{width:1440,height:900},acceptDownloads:true});
  p.on('pageerror',e=>issues.push(e.message));
  p.on('console',m=>{if(m.type()==='error')issues.push(m.text())});
  const click=s=>p.click(s);
  const wait=s=>p.waitForSelector(s,{timeout:180000});
  const save=async s=>{
    const promise=p.waitForEvent('download');
    await click(s);return fs.readFileSync(await (await promise).path());
  };
  await p.goto(url);
  await wait('body[data-source=metal]');
  assert.equal(await p.locator('#cards button').count(),7);
  await click('#selectSink');
  assert.equal(await p.locator('#choices button').count(),7);
  await click('#verifyPick');
  assert.equal(await p.inputValue('#layoutPick'),'offset4');
  await p.keyboard.press('Escape');
  await click('#cards button:nth-child(3)');
  assert.equal(await p.locator('#layoutPick').inputValue(),'plate6');
  await p.selectOption('#mesh','4');
  assert.match(await p.locator('#steps').innerText(),/28,800/);
  await p.selectOption('#computeDevice','cpu');
  assert.equal(await p.locator('#mesh').inputValue(),'2');
  await click('#beginSolve');await click('#cancelSolve');
  assert.equal(await p.locator('#runLabel').innerText(),'浏览器求解');
  await click('#run');await p.selectOption('#layoutPick','offset4');
  await p.fill('#customSpeed','1.7');
  await p.screenshot({path:'results/qa/web-panel.png'});
  for(const width of [320,390,768,1280,1440]){
    await p.setViewportSize({width,height:850});
    assert(!await p.evaluate(()=>document.documentElement.scrollWidth>innerWidth||document.querySelector('dialog').scrollWidth>document.querySelector('dialog').clientWidth));
  }
  await click('#beginSolve');
  await wait('#solveProgress[value]');
  await click('#minimize');
  await click('[data-mode=heat]');await click('#slice');
  await p.waitForTimeout(1000);
  await p.screenshot({path:'results/qa/web-running.png'});
  console.log('Static worker started and minimized');
  await p.waitForFunction(()=>document.querySelector('#runLabel').textContent==='查看结果'||document.querySelector('#solverError'),null,{timeout:180000});
  assert.equal(await p.locator('#solverError').count(),0);
  await click('#run');await wait('body[data-source=browser][data-case="offset4-1.7"]');
  assert.equal(await p.locator('#cards button:not(.empty)').count(),1);
  await p.waitForTimeout(3550);
  await p.screenshot({path:'results/qa/web-result.png'});
  await click('#quality');await wait('#returnRef');assert.match(await p.locator('article').innerText(),/没有同网格/);await click('#close');
  await click('#export');
  const meta=JSON.parse(await save('#fieldMeta'));
  const bytes=await save('#fieldBin');
  const samples=JSON.parse(await save('#features'));
  assert.equal(samples.rows.length,1);
  assert.equal(samples.rows[0].source,'wasm-gpu');
  assert.equal(meta.speed,1.7);assert.equal(meta.mode,'offset');
  assert.equal(meta.backend,'gpu');
  assert.equal(bytes.length,28311552);
  assert.equal(await p.locator('#peak').innerText(),(25+meta.rise*.65).toFixed(1));
  const field=new Field(meta,bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength));
  const err=Math.max(...profile(field).map(d=>Math.abs(d.flow/(meta.speed*1.344)-1)));
  assert(Math.abs(err-meta.massErr)<.00015);
  assert(streamlines(field).length>120);
  let count=0;
  for(let z=0;z<96;z++)for(let y=0;y<56;y++)for(let x=0;x<288;x++){
    if(!field.solid((x+.5)/2-64,(y+.5)/2,(z+.5)/2-24))continue;
    const i=9*(x+288*(y+56*z));
    assert.equal(field.buf[i]|field.buf[i+1]|field.buf[i+2]|field.buf[i+4]|field.buf[i+5]|field.buf[i+6],0);
    assert(field.buf[i+8]>0);count++;
  }
  assert.equal(count,12*56*24*8);
  await click('#close');
  await click('#switchGrid');await wait('body[data-source=metal]');
  await click('#run');await click('#savedFields button');await wait('body[data-source=browser]');
  await click('#reset');await wait('body[data-source=metal]');
  assert(!requests.some(f=>f.includes('/api/')||/\.bin$/.test(f)&&!f.endsWith('/plate4-2.bin')));
  assert(requests.includes('/web/finlab.wasm'));
  assert.deepEqual(issues,[]);
  console.log(meta);
  fs.writeFileSync('results/qa/web-ui.json',JSON.stringify({meta,requests,issues},null,2)+'\n');
}finally{
  await browser.close();server.close();
}
