import {chromium} from 'playwright-core';
import {strict as assert} from 'node:assert';
import fs from 'node:fs';
fs.mkdirSync('results/qa',{recursive:true});
const url=process.env.URL||'http://127.0.0.1:4178/';
const browser=await chromium.launch({channel:'chrome',headless:true,args:['--enable-gpu','--ignore-gpu-blocklist']});
const report={date:new Date().toISOString(),chrome:browser.version(),issues:[],loads:[],checks:[]};
try{
 const p=await browser.newPage({viewport:{width:1440,height:900},acceptDownloads:true});
 p.on('console',msg=>{if(msg.type()==='error'||msg.type()==='warning')report.issues.push(msg.text().slice(0,300))});
 p.on('pageerror',e=>report.issues.push(e.message));
 p.setDefaultTimeout(10000);
 const shot=async tag=>{await p.waitForTimeout(820);await p.mouse.move(0,0);await p.screenshot({path:'results/qa/'+tag+'.png'})};
 const click=sel=>p.locator(sel).click(),txt=sel=>p.locator(sel).innerText();
 async function waitKey(key){await p.waitForSelector('body[data-case="'+key+'"]');await p.waitForSelector('#loading',{state:'hidden'});report.loads.push(key)}
 const mark=s=>{console.log(s);report.checks.push(s)};
 async function range(id,value){await p.locator(id).evaluate((e,v)=>{e.value=v;e.dispatchEvent(new Event('input',{bubbles:true}))},value)}
 async function save(selector,name){
    const event=p.waitForEvent('download');await click(selector);
    const dl=await event;await dl.saveAs('results/qa/'+name);return fs.readFileSync('results/qa/'+name)
 }
 await p.goto(url);await waitKey('plate4-2');report.backend=await txt('#gpu');await shot('overview');
 const frames=await p.evaluate(async()=>{
   const start=performance.now();let n=0;
   while(performance.now()-start<1500){await new Promise(r=>requestAnimationFrame(r));n++}return n*1e3/(performance.now()-start)
 });
 report.fps=frames;mark(report.backend+' rAF '+frames.toFixed(1));
 assert.equal(await txt('#peak'),'80.0');
 await click('#play');await click('#play');await p.selectOption('#rate','.25');await click('#xray');await click('#xray');await click('#arrows');await click('#streams');await click('#arrows');await click('#streams');
 await click('#zoomIn');await click('#zoomOut');await click('#full');await p.keyboard.press('Escape');
 await click('#focus');await shot('channel');
 await p.selectOption('#views','inside');await shot('inside');
 await click('#resetView');await p.waitForTimeout(630);
 await click('#scene canvas');assert.match(await txt('#probe'),/铝材/);
 await click('#probe button');
 mark('orbit controls, playback, interior and metal probe');
 await click('#slice');await p.waitForTimeout(660);await click('#scene canvas');
 assert.match(await txt('#probe'),/探针/);await click('#probe button');
 await click('[data-mode=heat]');await shot('heat-section');
 await p.selectOption('#axis','z');await range('#cut','1.25');await p.waitForTimeout(700);await click('#scene canvas');
 assert.match(await txt('#probe'),/空气探针/);await click('#probe button');
 await p.selectOption('#axis','x');await range('#cut','4.25');await shot('cross');
 await click('#slice');await click('[data-mode=pressure]');await p.waitForTimeout(400);
 await click('[data-mode=ti]');await range('#isoLevel','24');await click('#isoOn');await click('#isoOn');
 await click('#frames button[data-v="1"]');await shot('turbulence');
 await click('#frames button[data-v="0"]');
 mark('3 cut orientations, 4 scalar fields, TI threshold, mean and instantaneous velocity');
 await click('[data-mode=speed]');await click('#profile');await click('[data-curve=heat]');await range('#station','123');
 const prof=await save('#curveCSV','profile.csv');assert.equal(prof.toString().split('\n').length,289);
 await click('#locate');assert.equal(await p.locator('#axis').inputValue(),'x');assert.equal(await p.locator('#cut').inputValue(),'-2.25');await click('#slice');
 await range('#power','80');await range('#ambient','18');assert.equal(await txt('#peak'),'85.7');
 await p.locator('#budget').fill('2');assert.match(await txt('#best'),/暂无/);await p.locator('#budget').fill('30');
 await click('#export');const saved=await save('#csv','view.csv');assert.equal(saved.toString().split('\n').length,8);
 const cut=await save('#sectionCSV','cross.csv');assert.equal(cut.toString().split('\n').length,56*96+1);await click('#close');
 const png=await save('#snap','scene.png');assert(png.length>40000);
 mark('pressure filter, thermal scaling, profile to cut, 3 CSV and PNG downloads');
 await click('#reset');await waitKey('plate4-2');await click('#quality');await click('#fine');await waitKey('plate4-2x');
 assert.equal(await txt('#peak'),'83.3');assert.equal(await txt('#dp'),'7.9');
 await click('#profile');await click('#locate');assert.equal(await p.locator('#cut').inputValue(),'0.125');await click('#slice');await click('#switchGrid');await waitKey('plate4-2');
 mark('fine grid and station spacing');
 for(let speed of [1,2,3]){
    await click('#speeds [data-v="'+speed+'"]');
    let prev=speed===1?'plate4':'pin6';
    await waitKey(prev+'-'+speed);
    for(let [i,id] of ['plate3','plate4','plate6','plate8','offset4','offset6','pin6'].entries()){
       await click('#cards button:nth-child('+(i+1)+')');await waitKey(id+'-'+speed);
       const c=JSON.parse(fs.readFileSync('public/data/'+id+'-'+speed+'.json'));
       assert.equal(await txt('#peak'),(25+c.rise*.65).toFixed(1));
    }
 }
 mark('all 21 standard cases');
 await click('#reset');await waitKey('plate4-2');
 for(let [width,height] of [[1280,720],[390,844],[768,1024]]){
   await p.setViewportSize({width,height});await p.waitForTimeout(100);
   const overflow=await p.evaluate(()=>document.documentElement.scrollWidth>innerWidth);
   assert(!overflow);
 }
 mark('responsive widths');
 assert.deepEqual(report.issues,[]);
}finally{
 fs.writeFileSync('results/qa/browser.json',JSON.stringify(report,null,2));await browser.close()
}
