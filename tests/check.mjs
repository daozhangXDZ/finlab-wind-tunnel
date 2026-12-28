import {chromium} from 'playwright-core';
const browser=await chromium.launch({channel:'chrome',headless:true,args:['--enable-gpu','--ignore-gpu-blocklist']});
try{
 const page=await browser.newPage({viewport:{width:1440,height:900}});
 page.on('pageerror',e=>console.log(e));
 page.on('console',m=>console.log(m.type(),m.text().slice(0,1000)));
 await page.goto('http://127.0.0.1:4178/');
 await page.waitForSelector('body[data-case]');
 await page.waitForTimeout(1000)
 const shot=async(name)=>{await page.waitForTimeout(1600);await page.screenshot({path:'results/'+name+'.png'});console.log(name,await page.evaluate(async()=>{let t=performance.now(),f=0;while(performance.now()-t<800){await new Promise(r=>requestAnimationFrame(r));f++}return [f*1e3/(performance.now()-t),document.getElementById('gpu').textContent,document.body.dataset.case]}))};
 await shot('v2');await page.click('[data-type=offset]');await shot('offset');await page.click('#slice');await shot('ycut');await page.selectOption('select#axis','z');await shot('zcut');await page.click('#slice');await page.click('#focus');await shot('close');
}finally{await browser.close()}
