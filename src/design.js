// Geometry in mm, measured from the upstream corner of the 64 x 48 mm base.
// Coordinates and extents snap to half millimetres on both solver grids.
export const keys=['x','z','l','w','h'];
export const snap=v=>Math.round(v*2)/2;
export const validFin=f=>f&&keys.every(k=>Number.isFinite(f[k])&&snap(f[k])===f[k])&&
  f.x>=0&&f.z>=0&&f.w>=.5&&f.l>=.5&&f.h>=1&&f.h<=26&&f.x+f.l<=64&&f.z+f.w<=48;
export const separate=(a,b)=>a.x+a.l<b.x||b.x+b.l<a.x||a.z+a.w<b.z||b.z+b.w<a.z;
export function checkDesign(fins){
  if(!Array.isArray(fins)||fins.length<1||fins.length>96)throw Error('请保留 1 至 96 片鳍片');
  return fins.map((f,i)=>{
    if(!validFin(f))throw Error('超出底板或高度范围，请按 0.5 mm 编辑');
    for(let j=0;j<i;j++)if(!separate(f,fins[j]))throw Error('片间至少留出 0.5 mm 空隙');
    return Object.fromEntries(keys.map(k=>[k,f[k]]));
  });
}
export function template(layout){
  const pitch=Number(layout.slice(-1)),mode=layout.slice(0,-1);
  if(mode==='plate')return plates(48/pitch,1,24,64);
  const fins=[];
  if(mode==='pin'){
    for(let i=0;i<8;i++)for(let j=0;j<8;j++)fins.push({x:2.5+8*i,z:1.5+6*j,l:3,w:3,h:24});
  }else if(mode==='offset'){
    for(let row=0;row<4;row++)for(let c=row%2?0:pitch/2;c<=48;c+=pitch){
      const z=Math.max(0,c-.5);
      fins.push({x:row*16,z,l:14,w:Math.min(48,c+.5)-z,h:24});
    }
  }else throw Error('未知布局');
  return checkDesign(fins);
}
export function plates(count,w,h,l){
  if(!Number.isInteger(count)||count<1||count>32)throw Error('片数应为 1 至 32');
  return checkDesign(Array.from({length:count},(_,i)=>({
    x:snap((64-l)/2),z:snap((i+.5)*48/count-w/2),l,w,h
  })));
}
export function designData(fins){
  const heights=new Uint8Array(128*96),open=new Float64Array(128).fill(48*28);
  let volume=0,area=64*48,top=0;
  for(const {x,z,l,w,h} of fins){
    top=Math.max(top,h);volume+=l*w*h;
    // Fin tops replace covered base. Lateral faces against side walls are insulated.
    area+=h*(2*w+l*((z>0)+(z+w<48)));
    for(let i=2*x;i<2*(x+l);i++){
      open[i]-=w*h;
      heights.fill(h*2,96*i+z*2,96*i+(z+w)*2);
    }
  }
  return {volume,area,top,heights,open,free:Math.min(...open)/(48*28)};
}
export function setupCustom(w,fins,speed){
  const rows=checkDesign(fins);
  const buffer=new Uint16Array(w.memory.buffer,w.design_buffer(),rows.length*5);
  buffer.set(rows.flatMap(f=>keys.map(k=>f[k]*2)));
  return w.init_design(rows.length,speed);
}

// Kinematic preview only. Split each horizontal ray at blocked half-cells.
// Transit time uses Q/A(x), never used to infer pressure, heat or turbulence.
export function previewPaths({heights,open},speed){
  const paths=[];
  for(let lane=0;lane<136;lane++){
    const j=lane*37%96,y=.25+((lane*29)%55)*.5,z=(j+.5)/2-24;
    let points=[],time=0;
    const end=()=>{if(points.length>4)paths.push(points);points=[]};
    for(let i=-52;i<206;i++){
      const inBase=i>=0&&i<128;
      if(inBase&&y*2<heights[i*96+j]){end();continue}
      const v=inBase?speed*1344/open[i]:speed;
      if(!points.length||i%3===0||i===127||i===205)points.push([(i+.5)/2-32,y,z,time,v]);
      time+=.5/v;
    }
    end();
  }
  return paths;
}
