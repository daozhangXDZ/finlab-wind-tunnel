import fs from 'node:fs';
import assert from 'node:assert/strict';
import {Field,CASES,streamlines} from '../src/field.js';
import {profile} from '../src/profile.js';
const dir='public/data/';
const all=fs.readdirSync(dir).filter(n=>n.endsWith('.json')).map(n=>JSON.parse(fs.readFileSync(dir+n)));
for(const key of CASES)for(let u=1;u<=3;u++)assert(all.some(c=>c.id===key+'-'+u));
const rows=[];
for(const c of all){
 const b=fs.readFileSync(dir+c.id+'.bin');
 const f=new Field(c,b.buffer);
 assert.equal(c.cells,144*48*28*c.res**3);
 assert(c.tiMax>.01 && c.tiMean>0 && c.tiMean<c.tiMax);
 assert(c.dp>0 && c.massErr<.04 && Math.abs(c.energyErr)<.025 && c.cgResidual<1e-4);
 assert(c.out<c.rise && c.out>0);
 const data=profile(f);
 const fluxErr=Math.max(...data.map(d=>Math.abs(d.flow/(c.speed*1.344)-1)));
 assert(Math.abs(fluxErr-c.massErr)<.00015);
 let count=0,k=0,max=0;
 for(let z=0;z<48*c.res;z++)for(let y=0;y<f.Y;y++)for(let x=0;x<f.X;x++,k+=9){
   const solid=f.solid((x+.5)/f.r-64,(y+.5)/f.r,(z+.5)/f.r-24);
   if(solid){
      count++;
      assert.equal(f.buf[k],0);assert.equal(f.buf[k+1],0);assert.equal(f.buf[k+2],0);
      assert(f.buf[k+8]>0);
   }
   max=Math.max(max,f.buf[k+8]);
 }
 for(let i=c.cells*9;i<f.buf.length;i++)max=Math.max(max,f.buf[i]);
 assert(Math.abs(max/100-c.rise)<.0051);
 const vol=c.mode==='pin'?64*9*24:48/c.pitch*24*(c.mode==='plate'?64:56);
 assert.equal(count,vol*c.res**3);
 const traces=streamlines(f);
 assert(traces.length>120);
 for(let line of traces){
    for(let i=0;i<line.length;i++){
       const [x,y,z,t]=line[i];assert(!f.solid(x,y,z));
       assert(line[i].every(Number.isFinite));
       if(i)assert(t>line[i-1][3]);
    }
 }
 const mid=data[64*f.r];
 rows.push({id:c.id,cells:c.cells,grid:1/c.res,U:c.speed,Q:65,Tin:25,Tpeak:25+c.rise*.65,Tout:25+c.out*.65,R:c.rise/100,dp:c.dp,bypass:mid.fraction,massError:c.massErr*100,energyError:c.energyErr*100,dpDrift:c.drift*100,peakMach:c.vmax/c.speed*.04*Math.sqrt(3),traces:traces.length});
}
const csv=['case,grid_cells,dx_mm,inlet_m_s,heat_W,inlet_C,peak_C,outlet_C,R_K_W,pressure_Pa,mid_bypass_percent,max_flux_error_percent,energy_error_percent,dp_drift_percent,peak_mean_Mach,streamlines',...rows.map(row=>Object.values(row).map(x=>typeof x==='number'?Math.round(x*1e5)/1e5:x).join(','))].join('\n')+'\n';
fs.writeFileSync('results/comparison.csv',csv);console.log(csv);
console.log('Validated',rows.length,'cases. Largest energy imbalance (%)',Math.max(...rows.map(d=>Math.abs(d.energyError))));
