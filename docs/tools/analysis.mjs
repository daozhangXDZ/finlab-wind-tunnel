import fs from 'node:fs';
import {fileURLToPath} from 'node:url';
import assert from 'node:assert/strict';
import {Field} from '../../src/field.js';
import {profile} from '../../src/profile.js';

process.chdir(fileURLToPath(new URL('../../',import.meta.url)));
export const read = file=>fs.readFileSync(file,'utf8');
export const save = (file,data)=>fs.writeFileSync('docs/'+file,data);
export const codes=['plate3','plate4','plate6','plate8','offset4','offset6','pin6'];
export const labels=['直板 2 mm','直板 3 mm','直板 5 mm','直板 7 mm','错列 3 mm','错列 5 mm','方针 3 mm'];
export const names=Object.fromEntries(codes.map((key,i)=>[key,labels[i]]));
export const chosen=['plate3','offset4','plate4'];
export const colors=['#007b70','#bd5428','#345aab'];
export const f=(x,n=1)=>Number(x).toFixed(n);
export const source=read('results/comparison.csv').trim();
const [head,...rows]=source.split(/\r?\n/);
const cols=head.split(',');
export const data=rows.map(row=>Object.fromEntries(row.split(',').map((v,i)=>[cols[i],i?+v:v])));
export const sample=(code,speed=2,fine=false)=>data.find(a=>a.case===code+'-'+speed+(fine?'x':''));
export const fine=chosen.map(code=>sample(code,2,true));
export const duct=Array.from(read('results/duct.log').matchAll(/DUCT\s+dx ([\d.]+) mm, G ([\d.]+) Pa\/m, exact ([\d.]+) Pa\/m, error ([+-]?[\d.]+) %/g),m=>m.slice(1).map(Number));
export const profiles=[], slices=[];
export function collect(){
 assert.equal(data.length,24,'Paper scope changed. Review the cohort and conclusions before rebuilding.');
 assert.equal(duct.length,3);
 assert(data.every(c=>c.heat_W===65&&c.inlet_C===25));
 assert(codes.every(code=>[1,2,3].every(v=>sample(code,v))));
 assert(fine.every(Boolean));
 for(const row of data){
   const c=JSON.parse(read('public/data/'+row.case+'.json'));
   const within=(a,b)=>assert(Math.abs(a-b)<.000006,'Summary out of sync: '+row.case);
   within(row.pressure_Pa,c.dp);within(row.peak_C,25+.65*c.rise);within(row.R_K_W,c.rise/100);
   within(row.outlet_C,25+.65*c.out);within(row.energy_error_percent,100*c.energyErr);
   within(row.max_flux_error_percent,100*c.massErr);
   assert(c.res===1/row.dx_mm&&c.speed===row.inlet_m_s&&c.cells===row.grid_cells);
 }
 const out=['case,x_mm,flow_L_s,top_L_s,top_percent,air_mix_C,TI_percent,static_pressure_Pa'];
 for(const c of fine){
   const key=c.case;
   const buf=fs.readFileSync('public/data/'+key+'.bin');
   const field=new Field(JSON.parse(read('public/data/'+key+'.json')),buf.buffer.slice(buf.byteOffset,buf.byteOffset+buf.length));
   const points=profile(field).map(p=>({...p,temp:25+.65*p.heat}));
   profiles.push(points);
   assert(Math.abs(points[256].fraction-c.mid_bypass_percent)<.00001);
   for(const p of points)out.push([key,...[p.x,p.flow,p.top,p.fraction,p.temp,p.ti,p.p].map(v=>f(v,6))].join(','));
   const pixels=[];
   for(let z=0;z<192;z++)for(let x=0;x<576;x++){
     const j=(x+576*(48+112*z))*9;
     const solid=field.solid((x+.5)/4-64,12.125,(z+.5)/4-24);
     const d=field.buf;
     pixels.push([solid?null:Math.hypot(d[j],d[j+1],d[j+2])/1024,25+d[j+8]*.0065,solid?null:d[j+3]*100/8192]);
   }
   slices.push(pixels);
 }
 save('data/profiles.csv',out.join('\n')+'\n');
 save('data/cases.csv',source+'\n');
 save('data/duct.csv',['dx_mm,computed_Pa_m,exact_Pa_m,relative_error_percent',...duct.map(d=>d.join(','))].join('\n')+'\n');
}
