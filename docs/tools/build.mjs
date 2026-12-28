import fs from 'node:fs';
import {marked} from 'marked';
import {read,save,collect,chosen,names,sample,fine,duct,data,f,codes} from './analysis.mjs';
import {figures} from './figures.mjs';

collect();figures();
let md=read('docs/paper.md');
function table(key,headers,rows){
 const start='<!-- generated:'+key+' -->',stop='<!-- end:'+key+' -->';
 const a=md.indexOf(start),b=md.indexOf(stop);
 if(a<0||b<a)throw Error('Missing table '+key);
 const lines=[headers,headers.map((_,i)=>i?'---:':'---'),...rows].map(r=>'| '+r.join(' | ')+' |');
 md=md.slice(0,a)+start+'\n\n'+lines.join('\n')+'\n\n'+md.slice(b);
}
table('fine',['布局','最高铝温 °C','热阻 K/W','压降 Pa','旁通 %','出口 °C'],fine.map((c,i)=>[
 names[chosen[i]],f(c.peak_C,2),f(c.R_K_W,4),f(c.pressure_Pa,2),f(c.mid_bypass_percent,2),f(c.outlet_C,2)
]));
table('duct',['格距 mm','计算值 Pa/m','参考值 Pa/m','相对偏差 %'],duct.map(d=>[f(d[0],3),f(d[1],7),f(d[2],7),f(d[3],4)]));
table('grid',['布局','铝温变化 K','压降变化 %','最大流量偏差 %','热量偏差 %'],fine.map((c,i)=>{
 const a=sample(chosen[i]);return [names[chosen[i]],f(c.peak_C-a.peak_C,2),f((c.pressure_Pa/a.pressure_Pa-1)*100,1),f(c.max_flux_error_percent,3),f(c.energy_error_percent,3)]
}));
const ordered=[...codes.flatMap(code=>[1,2,3].map(u=>sample(code,u))),...fine];
table('all',['识别码','格距 mm','来流 m/s','铝温 °C','压降 Pa','热阻 K/W','旁通 %'],ordered.map(c=>[
 c.case,f(c.dx_mm,2),c.inlet_m_s,f(c.peak_C),f(c.pressure_Pa,2),f(c.R_K_W,3),f(c.mid_bypass_percent,1)
]));
save('paper.md',md);
const inline=file=>fs.readFileSync('docs/'+file).toString('base64');
const [headline,sub,byline]=md.split('\n\n');
const body=md.slice(md.indexOf('## 摘要'));
let links=[];
let html=marked.parse(body,{gfm:true})
 .replace(/<h2>(.*?)<\/h2>/g,(_,t)=>{
   const id='sec-'+links.length;
   links.push([id,t]);return '<h2 id="'+id+'">'+t+'</h2>'
 })
 .replace(/<p><img src="([^"]+)" alt="([^"]+)"><\/p>\s*<p><em>(.*?)<\/em><\/p>/g,(_,file,alt,caption)=>{
    const src='data:image/'+(file.endsWith('.svg')?'svg+xml':'png')+';base64,'+inline(file);
    return '<figure><button class="enlarge" aria-label="放大'+alt+'"><img src="'+src+'" alt="'+alt+'"><span>放大 ↗</span></button><figcaption>'+caption+'</figcaption></figure>'
 })
 .replace(/<a href="(data\/[^"]+\.csv)">/g,(_,file)=>'<a class="file" download="finlab-'+file.split('/').pop()+'" href="data:text/csv;charset=utf-8;base64,'+inline(file)+'">')
 .replace(/<table>/g,'<div class="scroll" tabindex="0"><table>').replace(/<\/table>/g,'</table></div>')
 .replace(/<p><strong>关键词/g,'<p class="keywords"><strong>关键词')
 .replace(/<p><strong>表 (\d)/g,'<p class="caption"><strong>表 $1')
 .replace('<!-- explorer -->',read('docs/tools/explorer.html'));
const toc=links.map(([id,title],i)=>'<a href="#'+id+'"><span>'+(['A','01','02','03','04','05','06','07','R','S'][i]??'')+'</span>'+title.replace(/^[0-9]　/,'')+'</a>').join('\n');
const model=fine.map((d,i)=>{
 const c=JSON.parse(read('public/data/'+d.case+'.json'));
 return {name:names[chosen[i]],dp:c.dp,peak:25+c.rise*.65};
});
const entries={
 title:headline.substring(2),subtitle:sub,meta:byline.replaceAll('**',''),toc,
 article:html,style:read('docs/tools/paper.css'),script:read('docs/tools/reader.js').replace('/*CASES*/',JSON.stringify(model)),
 csv:inline('data/cases.csv')
};
const page=read('docs/tools/page.html').replace(/@@(\w+)@@/g,(_,key)=>entries[key]);
save('paper.html',page);
console.log('Paper rendered',data.length,'cases,',links.length,'sections,',Buffer.byteLength(page),'bytes');
