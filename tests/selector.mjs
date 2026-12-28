import {chromium} from 'playwright-core';
import {strict as assert} from 'node:assert';
import fs from 'node:fs';
const url=process.env.URL||'http://127.0.0.1:4178/';
const browser=await chromium.launch({channel:'chrome',headless:true,args:['--enable-gpu','--ignore-gpu-blocklist']});
try{
 const p=await browser.newPage({viewport:{width:1440,height:900},acceptDownloads:true});
 const issues=[];
 p.on('pageerror',err=>issues.push(err.message));
 p.setDefaultTimeout(9000);
 await p.goto(url);
 await p.waitForSelector('body[data-case="plate4-2"]');
 await p.click('#selectSink');
 const budget=p.locator('#pickLimit');
 const pick=()=>p.innerText('#suggest');
 assert.equal(await p.locator('#choices button').count(),7);
 assert((await pick()).includes('错列 3 mm'));
 await p.fill('#pickSpeed','1.5');
 await budget.fill('15');
 assert((await pick()).includes('直板 3 mm'));
 await p.mouse.move(1,1);
 for(const [width,height] of [[1440,900],[960,800],[390,844],[320,680]]){
   await p.setViewportSize({width,height});
   const overflow=await p.evaluate(()=>['header','dialog','#choices',...Array(7).fill(0).map((_,i)=>'#choices button:nth-child('+(i+1)+')')]
      .filter(q=>{const el=document.querySelector(q);return el.scrollWidth>el.clientWidth+1}));
   assert.deepEqual(overflow,[],width+'px '+overflow);
   if([1440,390,320].includes(width))await p.screenshot({path:'results/qa/selector-'+width+'.png'});
 }
 await p.setViewportSize({width:1440,height:900});
 await budget.fill('15.7');
 assert((await pick()).includes('错列 3 mm'));
 assert((await p.innerText('.bestPick')).includes('≈'));
 assert((await p.innerText('#risk')).includes('可能超压'));
 await budget.fill('0');
 assert.equal(await p.locator('#verifyPick').count(),0);
 assert.equal(await p.locator('.overPick').count(),7);
 await budget.fill('2');
 await p.check('#adjustSpeed');
 assert((await pick()).includes('直板 5 mm'));
 await p.uncheck('#adjustSpeed');
 await budget.fill('15');
 const [download]=await Promise.all([p.waitForEvent('download'),p.click('a[href="./fins.onnx"]')]);
 assert.deepEqual(fs.readFileSync(await download.path()),fs.readFileSync('models/fins.onnx'));
 await p.click('#verifyPick');
 assert.equal(await p.inputValue('#layoutPick'),'plate4');
 assert.equal(await p.inputValue('#customSpeed'),'1.5');
 assert.equal(await p.inputValue('#mesh'),'2');
 await p.keyboard.press('Escape');
 assert.equal(await p.getAttribute('body','data-case'),'plate4-2');
 assert.deepEqual(issues,[]);
 console.log('Selector passed: 4 viewports, budget, proximity, speed, no solution, download and solver handoff');
}finally{await browser.close()}
