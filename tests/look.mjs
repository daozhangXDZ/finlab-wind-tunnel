import {chromium} from 'playwright-core';
const browser=await chromium.launch({channel:'chrome',headless:true,args:['--enable-unsafe-webgpu','--enable-gpu','--ignore-gpu-blocklist','--disable-background-timer-throttling']});
try{
 const page=await browser.newPage({viewport:{width:+process.env.W||1440,height:+process.env.H||900},deviceScaleFactor:1});
 let errors=0;
 page.on('pageerror',e=>{if(errors++<5)console.log('ERROR',e)});
 page.on('console',m=>{if(errors++<8)console.log(m.type(),m.text().slice(0,1500))});
 await page.goto('http://127.0.0.1:4178/'+(process.env.GL?'?gl=1':''));
 await page.waitForSelector('body[data-case]',{timeout:6500}).catch(()=>{});
 const shot=async(name)=>{await page.waitForTimeout(1150); await page.screenshot({path:'results/'+name+'.png'});console.log(name,await page.evaluate(()=>[document.getElementById('gpu').textContent,document.body.dataset.case,document.querySelector('aside').scrollHeight,document.querySelector('aside').clientHeight]))};
 await shot(process.argv[2]||'home');
 if(process.argv[3]){
   for(let key of process.argv.slice(3)){await page.click(key,{timeout:3000});await shot(key.replace(/[^a-z0-9]/gi,''))}
 }
}finally{await browser.close()}
