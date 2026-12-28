import {designData} from './design.js';
// World coordinates (mm) coincide with Blender's exported Y-up geometry.
// Cell i = x + nx*(y + ny*z), with the base in a second slab below y=0.
export const TYPES={plate:'直板鳍片',offset:'错列鳍片',pin:'方针阵列'};
export const CASES=['plate3','plate4','plate6','plate8','offset4','offset6','pin6'];
export const fields={
 speed:{name:'风速',unit:'m/s', colors:['#4938ce','#1668ff','#09c8ff','#20f1dc','#88faa3','#ffe15c','#ff802b']},
 heat:{name:'温度',unit:'°C',colors:['#2449b0','#119be6','#23d2cd','#ffe359','#ff9635','#ff4727','#bc103d']},
 ti:{name:'湍流强度',unit:'%',colors:['#23368a','#455cfb','#04c2e6','#5df5b5','#ffeb64','#fe8341','#ff326f']},
 pressure:{name:'静压',unit:'Pa',colors:['#233da7','#148aed','#11d7e4','#e4f3fd','#ffda79','#ff8350','#ec3f55']}
};
export function bounds(info,name){
 if(name==='heat')return [0,info.rise];
 if(name==='ti')return [0,Math.max(.25,Math.min(.8,Math.ceil(info.tiMax*4)/4))];
 if(name==='pressure')return [-info.dp*.7,info.dp*.7];
 return [0,Math.ceil(info.vmax*2)/2];
}
export function palette(name){
 let stops=fields[name].colors.map(c=>parseInt(c.slice(1),16));
 let lut=new Uint8Array(256*3);
 for(let i=0;i<256;i++){
   const v=i*(stops.length-1)/255,k=Math.min(Math.floor(v),stops.length-2),f=v-k;
   for(let j=0;j<3;j++){
      let shift=16-8*j;
      lut[3*i+j]=Math.round(((stops[k]>>shift)&255)*(1-f)+((stops[k+1]>>shift)&255)*f);
   }
 }
 return lut;
}
export const clamp=(v,l,h)=>Math.max(l,Math.min(h,v));
export const value=(v,mode)=>mode==='speed'?v[6]:mode==='heat'?v[3]:mode==='ti'?v[4]:v[5];
export class Field{
 constructor(info,buf){
   this.info=info; this.buf=new Int16Array(buf);this.r=info.res;
   if(info.mode==='custom')this.heights=designData(info.fins).heights;
   const r=this.r;this.X=144*r;this.Y=28*r;this.L=this.X*this.Y;
   if(this.buf.length!==info.cells*9+144*48*4*r**3)throw Error('算例数据长度异常');
   this.frame=0;this.sample=new Float64Array(8);
 }
 solid(x,y,z){
   if(x< -32||x>=32||y>=28||z< -24||z>=24)return false;
   if(y<0)return true;
   if(this.heights)return 2*y<this.heights[Math.floor(2*(x+32))*96+Math.floor(2*(z+24))];
   if(y>=24)return false;
   let {mode,pitch:p}=this.info;
   let X=x+32,Z=z+24;
   if(mode==='pin')return Math.abs(X%8-4)<1.5&&Math.abs(Z%p-p/2)<1.5;
   if(mode==='offset'){
     if(X%16>=14)return false;
     if(Math.floor(X/16)%2)Z+=p/2;
   }
   return Math.abs(Z%p-p/2)<.5;
 }
 temp(x,y,z){
   let r=this.r,a=clamp(Math.floor((x+64)*r),0,this.X-1),b=clamp(Math.floor(y*r),-4*r,this.Y-1),c=clamp(Math.floor((z+24)*r),0,48*r-1);
   return this.buf[b<0?this.info.cells*9+a+this.X*(b+4*r+c*4*r):9*(a+this.X*b+c*this.L)+8]/100;
 }
 // Trilinear velocity, with solid-node velocity fixed to zero. For scalar
 // probes on either side of the interface, never average metal and air.
 get(x,y,z){
   const r=this.r,X=this.X,L=this.L,info=this.info,d=this.buf,w=this.frame;
   const a=clamp((x+64)*r-.5,0,X-1.00001),b=clamp(y*r-.5,0,this.Y-1.00001),c=clamp((z+24)*r-.5,0,48*r-1.00001);
   const i=a|0,j=b|0,k=c|0,fx=a-i,fy=b-j,fz=c-k,base=i+j*X+k*L;
   let vx=0,vy=0,vz=0,ti=0,heat=0,p=0,weight=0;
   for(let n=0;n<8;n++){
     const t=(n&1?fx:1-fx)*(n&2?fy:1-fy)*(n&4?fz:1-fz);
     const o=(base+(n&1)+(n&2?X:0)+(n&4?L:0))*9;
     if(!(d[o]||d[o+1]||d[o+2]||d[o+3]||d[o+4]||d[o+5]||d[o+6]))continue;
     vx+=d[o+w]*t;vy+=d[o+1+w]*t;vz+=d[o+2+w]*t;heat+=d[o+8]*t;ti+=d[o+3]*t;p+=d[o+7]*t;weight+=t;
   }
   const v=this.sample;
   v[0]=vx/1024;v[1]=vy/1024;v[2]=vz/1024;v[6]=Math.sqrt(vx*vx+vy*vy+vz*vz)/1024;
   const scale=1/(weight||1);
   v[3]=heat*.01*scale;v[4]=ti/8192*scale;
   v[5]=p/64*scale+info.dp*(8-x)/144;
   return v;
 }
}
// Deterministic low-discrepancy seeds. RK2 in arclength, accumulated physical
// travel time in milliseconds. Stop rather than drawing across any obstacle.
export function streamlines(field,focus=false){
 let lines=[],r=field.r;
 function trace(x,y,z,dir,count){
   const points=[];
   let time=0;
   const ds=focus?.21:.48;
   for(let n=0;n<count;n++){
     if(x< -64||x>=80||y<=0||y>=28||Math.abs(z)>=24||field.solid(x,y,z))break;
     let v=field.get(x,y,z);
     if(v[6]<.025)break;
     const du=dir*ds/v[6]*.5;
     let a=x+v[0]*du,b=y+v[1]*du,c=z+v[2]*du;
     if(field.solid(a,b,c))break;
     if(n%2===0||focus)points.push([x,y,z,time,v[6],v[3],v[4],v[5]]);
     v=field.get(a,b,c);
     if(v[6]<.025)break;
     let dt=dir*ds/v[6];
     x+=dt*v[0];y+=dt*v[1];z+=dt*v[2];time+=dt;
   }
   return points;
 }
 function seed(x,y,z,both=false){
   let path=trace(x,y,z,1,focus?570:390);
   if(both)path=trace(x,y,z,-1,focus?430:170).slice(1).reverse().concat(path);
   if(path.length>6)lines.push(path);
 }
 for(let i=1;i<=(focus?320:140);i++){
   let z=46.9*((i*.7548776662)%1-.5),y=.6+26.8*((i*.569840291)%1);
   seed(-63.9,y,z);
 }
 // Interstitial paths and separated wake regions missed by inlet-only seeds
 for(let i=1;i<=(focus?195:42);i++){
    const z=(focus?9:46)*((i*.7548776662)%1-.5),y=.6+24*((i*.569840291)%1);
    seed(focus?-25:33+(i*7.143)%24,y,z,true);
 }
 return lines;
}
