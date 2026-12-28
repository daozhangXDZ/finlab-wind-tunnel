import assert from 'node:assert/strict';
import fs from 'node:fs';
import {pathToFileURL} from 'node:url';
import path from 'node:path';
import os from 'node:os';
import {chromium} from 'playwright-core';
import {marked} from 'marked';
const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'finlab-docs-'));
console.log('Preview directory',tmp);
const results={cases:24,links:0,files:[],errors:[],sizes:[]};
const source=f=>fs.readFileSync(f,'utf8');
for(let file of ['AGENTS.md','README.md','RESULTS.md','docs/DEVELOPMENT.md','docs/NUMERICS.md','docs/WEB.md','docs/MODEL.md','docs/EDITOR.md','docs/paper.md']){
 const md=source(file);
 marked.walkTokens(marked.lexer(md),token=>{
    if(!['image','link'].includes(token.type)||/^https?:/.test(token.href))return;
    const [ref,id]=token.href.split('#');
    const local=ref?path.resolve(path.dirname(file),decodeURI(ref)):path.resolve(file);
    assert(fs.existsSync(local),file+' missing '+token.href);
    if(id)assert(source(local).includes('id="'+id+'"'),'missing anchor '+id);
    results.links++;
 });
 results.files.push(file);
}
const readCSV=f=>source(f).trim().split(/\r?\n/);
assert.equal(readCSV('docs/data/cases.csv').length,25);
assert.equal(readCSV('docs/data/profiles.csv').length,1729);
assert.equal(readCSV('docs/data/duct.csv').length,4);
assert.equal(readCSV('docs/data/surrogate.csv').length,15);
assert.equal(source('docs/data/cases.csv').trim(),source('results/comparison.csv').trim());
const offline=path.join(tmp,'article.html');
fs.copyFileSync('docs/paper.html',offline);
const b=await chromium.launch({channel:'chrome',headless:true});
try{
 const ctx=await b.newContext({offline:true,acceptDownloads:true,viewport:{width:1440,height:1000}});
 const p=await ctx.newPage();
 p.setDefaultTimeout(5000);
 p.on('pageerror',e=>results.errors.push(e.message));
 p.on('request',r=>{if(!/^(data:|file:|blob:)/.test(r.url()))results.errors.push(r.url())});
 await p.goto(pathToFileURL(offline).href);
 await p.evaluate(async()=>{await document.fonts.ready;await Promise.all([...document.images].map(img=>img.decode()))});
 const snap=name=>p.screenshot({path:path.join(tmp,name+'.png')});
 await snap('desktop');
 assert.equal(await p.locator('figure').count(),9);
 assert.equal(await p.locator('table').count(),6);
 assert.equal(await p.locator('article .caption').count(),6);
 assert.equal(await p.locator('article .file').count(),4);
 assert.equal(await p.locator('article table').last().locator('tbody tr').count(),24);
 const tableRows=await p.locator('table').last().locator('tbody tr').evaluateAll(rows=>rows.map(r=>[...r.cells].map(c=>c.textContent)));
 for(const line of readCSV('docs/data/cases.csv').slice(1)){
   const a=line.split(',');
   const cells=tableRows.find(c=>c[0]===a[0]);
   assert.deepEqual(cells,[a[0],(+a[2]).toFixed(2),a[3],(+a[6]).toFixed(1),(+a[9]).toFixed(2),(+a[8]).toFixed(3),(+a[10]).toFixed(1)]);
 }
 assert.equal(await p.locator('nav a').count(),10);
 assert(await p.evaluate(()=>[...document.querySelectorAll('nav a')].every(a=>document.querySelector(a.hash))));
 await p.click('nav a[href="#sec-4"]');
 await p.locator('#explorer').scrollIntoViewIfNeeded();
 for(const [n,expected] of [[6,'暂无'],[9,'直板 3 mm'],[15,'错列 3 mm'],[30,'直板 2 mm']]){
   await p.click('[data-p="'+n+'"]');
   assert((await p.innerText('#conclusion')).includes(expected));
 }
 await p.click('[data-p="15"]');
 await snap('budget');
 await p.locator('figure .enlarge').nth(4).click();await p.locator('dialog[open]').waitFor();
 await p.locator('#imageView img').evaluate(img=>img.decode());await snap('fields');
 await p.click('#imageView img');assert(await p.locator('#imageView img').evaluate(el=>el.classList.contains('large')));
 await p.keyboard.press('Escape');
 for(let i=0;i<4;i++){
   const [dl]=await Promise.all([p.waitForEvent('download'),p.locator('.file').nth(i).click()]);
   const ref='docs/data/'+dl.suggestedFilename().replace('finlab-','');
   assert(fs.readFileSync(await dl.path()).equals(fs.readFileSync(ref)));
 }
 await p.pdf({path:path.join(tmp,'print.pdf'),printBackground:true,preferCSSPageSize:true});
 for(const [width,height] of [[1440,1000],[1024,800],[768,1024],[390,844],[350,770]]){
   await p.setViewportSize({width,height});await p.evaluate(()=>window.scrollTo(0,0));await p.waitForTimeout(70);
   const overflow=await p.evaluate(()=>document.documentElement.scrollWidth-innerWidth);
   assert(overflow<=1,'viewport overflow '+width+' '+overflow);
   if(width===390)await snap('mobile');
   results.sizes.push(width);
 }
 assert.deepEqual(results.errors,[]);
 console.log('Verified offline figures, table values, CSV downloads, pressure selector, anchors and viewport widths.',results);
}finally{await b.close()}
