import {chromium} from 'playwright-core';
import {strict as assert} from 'node:assert';
import fs from 'node:fs';
fs.mkdirSync('results/qa',{recursive:true});
const browser=await chromium.launch({channel:'chrome',headless:true,args:['--enable-gpu','--ignore-gpu-blocklist']});
const p=await browser.newPage({viewport:{width:1440,height:900}});
const report={errors:[],cases:[]};
try{
 p.on('pageerror',e=>report.errors.push(e.message));p.on('console',m=>{if(m.type()==='error')report.errors.push(m.text())});
 await p.goto('http://127.0.0.1:4178/?case=plate3-2x');
 for(let key of ['plate3','plate4','offset4']){
    let c=JSON.parse(fs.readFileSync('public/data/'+key+'-2x.json'));
    if(key!=='plate3')await p.locator('#cards button').nth(key==='plate4'?1:2).click();
    await p.waitForSelector('body[data-case="'+c.id+'"]');
    await p.waitForTimeout(750);
    const peak=await p.locator('#peak').innerText(),dp=await p.locator('#dp').innerText();
    assert.equal(peak,(25+.65*c.rise).toFixed(1));assert.equal(dp,c.dp.toFixed(1));
    report.cases.push({id:c.id,peak,dp});
    if(key==='plate3'){
       await p.screenshot({path:'results/qa/fine.png'});
       await p.locator('#budget').fill('15');assert.match(await p.locator('#best').innerText(),/错列/);
       await p.locator('#budget').fill('9');assert.match(await p.locator('#best').innerText(),/直板 3/);
       await p.locator('#budget').fill('30');
    }
 }
 await p.click('[data-mode=heat]');await p.click('#slice');await p.waitForTimeout(820);
 await p.screenshot({path:'results/qa/fine-heat.png'});
 assert.deepEqual(report.errors,[]);console.log(report);
}finally{await browser.close();fs.writeFileSync('results/qa/fine.json',JSON.stringify(report,null,2))}
