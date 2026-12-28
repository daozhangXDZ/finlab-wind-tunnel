import {crc32,deflateSync} from 'node:zlib';
import {save,profiles,slices,sample,fine,colors,codes,labels,names,chosen,f} from './analysis.mjs';
const ink='#132c40',muted='#486375',rule='#d6e2e8',green=colors[0],amber=colors[1],blue=colors[2],paper='#f8fbfc';
const txt=(x,y,s,size=21,fill=ink,anchor='start',weight=500)=>'<text x="'+x+'" y="'+y+'" font-size="'+size+'" text-anchor="'+anchor+'" fill="'+fill+'" font-weight="'+weight+'">'+s+'</text>';
const line=(x,y,X,Y,col=rule,width=2,dash='')=>'<line x1="'+x+'" y1="'+y+'" x2="'+X+'" y2="'+Y+'" stroke="'+col+'" stroke-width="'+width+'" stroke-dasharray="'+(dash||'none')+'"/>';
const box=(x,y,w,h,c,r=0)=>'<rect x="'+x+'" y="'+y+'" width="'+w+'" height="'+h+'" rx="'+r+'" fill="'+c+'"/>';
const dot=(x,y,r,fill,stroke=fill)=>'<circle cx="'+x+'" cy="'+y+'" r="'+r+'" fill="'+fill+'" stroke="'+stroke+'" stroke-width="3"/>';
function fig(id,title,h,body,w=1180){
 const s='<svg xmlns="http://www.w3.org/2000/svg" width="'+w+'" height="'+h+'" viewBox="0 0 '+w+' '+h+'" role="img"><title>'+title+'</title><rect width="100%" height="100%" fill="'+paper+'"/><g font-family="Helvetica Neue,Arial,PingFang SC,Microsoft YaHei,sans-serif" style="font-variant-numeric:tabular-nums">'+body+'</g></svg>';
 save('figures/'+id+'.svg',s)
}
const blend=(a,b,t)=>'#'+[1,3,5].map(i=>Math.round((1-t)*parseInt(a.slice(i,i+2),16)+t*parseInt(b.slice(i,i+2),16)).toString(16).padStart(2,'0')).join('');
function geometry(){
 let s=txt(36,42,'侧视  /  固体与风道',23,ink,'start',700)+txt(1144,42,'长度单位  mm',18,muted,'end');
 const x=86,y=85,k=7;
 s+=box(x,y,k*144,k*28,'#e3edf2')+box(x,y,k*144,k*4,'#bce8e2');
 for(let i=0;i<3;i++){
   const b=y+54+55*i;
   for(let [start,end] of [[x+14,x+189],[x+684,x+981]]){
     s+=line(start,b,end,b,'#41859b',3)+'<path d="M'+end+' '+(b-7)+' l15 7 -15 7Z" fill="#41859b"/>';
   }
 }
 s+=box(x+32*k,y+4*k,k*64,k*24,'#99adbf')+box(x+32*k,y+28*k,k*64,k*4,ink)+box(x+52*k,y+32*k,k*24,11,amber);
 s+=line(x,y,x+144*k,y,ink,3)+line(x,y+k*28,x+144*k,y+k*28,ink,3);
 s+=txt(534,206,'铝鳍片  64 × 24',24,ink,'middle',700)+txt(534,354,'热源  24 × 24',20,amber,'middle',700);
 s+=txt(532,106,'顶部旁通  4',19,green,'middle',700)+txt(198,227,'进风  +X',19,muted,'middle')+txt(910,227,'流出',19,muted,'middle');
 s+=txt(73,88,'28',18,muted,'end')+txt(73,286,'0',18,muted,'end')+txt(75,204,'Y',20,muted,'end');
 for(const n of [-64,-32,32,80])s+=txt(x+(n+64)*k,345,n,18,muted,'middle');
 s+=txt(777,303,'底板厚 4',18,muted)+txt(1130,345,'X',18,muted,'middle');
 s+=line(36,377,1144,377)+txt(36,417,'俯视  /  三种布局的局部形式',23,ink,'start',700)+txt(1144,417,'来流从左向右',18,muted,'end');
 for(let n=0;n<3;n++){
  let x=40+376*n;
  s+=box(x,440,346,138,'#dfebf0',4);
  for(let j=0;j<6;j++){
    if(n===0)s+=box(x,451+j*22,346,6,'#275268',2);
    if(n===1)for(let i=0;i<4;i++)s+=box(x+86*i,446+j*22+(i%2)*11,75,6,'#275268',2);
    if(n===2&&j<5)for(let i=0;i<9;i++)s+=box(x+12+38*i,447+j*27,15,15,'#275268',2);
  }
  s+=txt(x+173,615,['整片直板','错列短片','方针阵列'][n],21,ink,'middle',650);
 }
 fig('geometry','风道边界与三种鳍片结构示意',644,s)
}
function matrix(){
 let s=txt(39,54,'布局与净距',22,ink,'start',700);
 for(let m=0;m<2;m++){
   const a=227+470*m,color=[amber,blue][m],key=['peak_C','pressure_Pa'][m];
   s+=txt(a+222,45,['最高铝温  /  °C','整段压降  /  Pa'][m],23,color,'middle',700);
   for(let v=1;v<=3;v++){
     let x=a+(v-1)*150;
     s+=txt(x+72,83,v+' m/s',19,muted,'middle');
     for(let j=0;j<7;j++){
        let value=sample(codes[j],v)[key],p=m?Math.log1p(value)/Math.log1p(200):(value-60)/125;
        let y=104+57*j;
        s+=box(x,y,144,51,blend(m?'#eef2fc':'#fff0e4',color,p),5)+txt(x+72,y+33,f(value,m?2:1),23,p>.64?'#fff':ink,'middle',600);
     }
   }
 }
 labels.forEach((n,i)=>s+=txt(39,137+57*i,n,21,ink,'start',600));
 s+=txt(39,543,'色深表示数值大小。温度采用线性标度，压降采用 ln(1 + Δp) 标度。',18,muted);
 fig('screen','标准网格下七种布局在三档风速下的最高铝温和压降',571,s)
}
function trade(){
 const x=p=>100+43.2*p,y=t=>438-16.2*(t-65);
 let s=txt(36,43,'最高铝温  /  °C',22,ink,'start',700)+txt(1144,43,'同流量  2.688 L/s     ·     加密网格',20,muted,'end');
 for(let t=65;t<=85;t+=5)s+=line(x(0),y(t),x(24),y(t))+txt(x(0)-14,y(t)+7,t,19,muted,'end');
 for(let p=0;p<=24;p+=3)s+=txt(x(p),475,p,18,muted,'middle');
 for(let p of [9,15])s+=line(x(p),80,x(p),438,'#657d8e',2,'6 6')+txt(x(p),72,p+' Pa 预算',18,muted,'middle');
 for(let i of [0,1,2]){
   const d=fine[i],X=x(d.pressure_Pa),Y=y(d.peak_C),color=colors[i],a=i===2?-1:1;
   const anchor=a===1?'start':'end';
   const mid=i===1;
   s+=dot(X,Y,10,color,'#fff')+txt(mid?X:X+20*a,mid?Y-20:Y-7,names[chosen[i]],22,color,mid?'middle':anchor,700)+txt(mid?X:X+20*a,mid?Y+32:Y+21,f(d.peak_C)+' °C · '+f(d.pressure_Pa,2)+' Pa',18,ink,mid?'middle':anchor);
 }
 s+=txt(618,517,'整段压降  /  Pa',20,muted,'middle');
 fig('trade','三种加密方案的温度和压降',548,s);
}
function grid(){
 let s=txt(36,50,'同一布局下的压降变化  /  Pa',24,ink,'start',700);
 s+=dot(750,42,8,'#fff',muted)+txt(770,49,'0.50 mm',20,muted)+dot(921,42,8,ink)+txt(941,49,'0.25 mm',20,muted);
 const x=a=>217+a*9.4;
 for(let i=0;i<=90;i+=10)s+=line(x(i),90,x(i),370)+txt(x(i),402,i,19,muted,'middle');
 for(let i=0;i<3;i++){
   const a=sample(chosen[i]).pressure_Pa,b=fine[i].pressure_Pa,y=133+105*i;
   s+=txt(36,y+6,names[chosen[i]],23,ink,'start',650)+line(x(b),y,x(a),y,colors[i],5)+dot(x(b),y,9,colors[i])+dot(x(a),y,9,'#fff',muted)+txt(x(a)+17,y+6,f(a,2),20,muted)+txt(x(b)-13,y-17,f(b,2),20,colors[i],'middle',650);
 }
 s+=line(x(30),84,x(30),372,amber,2,'5 6')+txt(x(30)+9,99,'30 Pa 预算',18,amber);
 fig('sensitivity','网格加密前后的整段压降',432,s)
}
function along(){
 let s='';
 chosen.forEach((c,i)=>{let x=252+i*273;s+=line(x,38,x+38,38,colors[i],5)+txt(x+49,45,names[c],20,ink)});
 const X=x=>100+(x+64)*7.2;
 for(let j=0;j<2;j++){
   const y0=110+j*302,Y=v=>y0+200-(v-(j?0:10))*200/(j?20:25);
   s+=txt(34,y0-20,j?'截面平均湍流强度  /  %':'顶部净流量占比  /  %',21,ink,'start',700)+box(X(-32),y0,X(32)-X(-32),200,'#e8f0f4');
   for(let t=j?0:10;t<=(j?20:35);t+=5)s+=line(X(-64),Y(t),X(80),Y(t))+txt(79,Y(t)+6,t,18,muted,'end');
   for(let x=-64;x<=80;x+=16)s+=txt(X(x),y0+228,x,17,muted,'middle');
   profiles.forEach((p,i)=>{
     let path=p.map(v=>f(X(v.x),2)+','+f(Y(j?v.ti:v.fraction),2)).join(' ');
     s+='<polyline points="'+path+'" fill="none" stroke="'+colors[i]+'" stroke-linejoin="round" stroke-width="3.1"/>';
   });
 }
 s+=txt(620,687,'流向坐标 X  /  mm        阴影为鳍片区',19,muted,'middle');
 fig('profiles','三组加密算例的顶部旁通和截面平均湍流强度',713,s)
}
// Lossless RGB chart raster, one sample per native lattice cell.
function png(vals,col,range,stops){
 const W=576,H=192,raw=Buffer.alloc(H*(1+3*W));let pos=0;
 const rgb=stops.map(c=>[1,3,5].map(i=>parseInt(c.slice(i,i+2),16)));
 vals.forEach((v,i)=>{
    if(i%W===0)pos++;
    let t=Math.max(0,Math.min(1,(v[col]-range[0])/(range[1]-range[0])))*(rgb.length-1);
    const k=Math.min(rgb.length-2,Math.floor(t));
    for(let j=0;j<3;j++)raw[pos++]=v[col]==null?[173,190,201][j]:Math.round(rgb[k][j]+(rgb[k+1][j]-rgb[k][j])*(t-k));
 });
 const uint=n=>{let v=Buffer.alloc(4);v.writeUInt32BE(n);return v};
 const chunk=(id,b)=>{const p=Buffer.concat([Buffer.from(id),b]);return Buffer.concat([uint(b.length),p,uint(crc32(p))])};
 return Buffer.concat([Buffer.from('89504e470d0a1a0a','hex'),chunk('IHDR',Buffer.concat([uint(W),uint(H),Buffer.from([8,2,0,0,0])])),chunk('IDAT',deflateSync(raw)),chunk('IEND',Buffer.alloc(0))]).toString('base64')
}
function maps(){
 const stops=[['#101e4e','#1a66ad','#0eb4cf','#93e3b0','#ffe673'],['#1b3677','#267dba','#45cfca','#ffde81','#f68142','#a71939'],['#17204e','#335abe','#02a6c8','#b2e674','#ffe463','#ff714f']];
 const ranges=[[0,4.2],[25,85],[0,35]];
 let s=txt(36,44,'Y = 12.125 mm   ·   水平截面',23,ink,'start',700)+txt(1764,44,'X  −64 → 80 mm     /     Z  −24 → 24 mm',21,muted,'end');
 for(let i=0;i<3;i++){
   let x=20+i*592;
   s+=txt(x+288,102,['时均速度模  /  m/s','铝材与空气温度  /  °C','解析湍流强度  /  %'][i],27,ink,'middle',650);
   s+='<defs><linearGradient id="g'+i+'">'+stops[i].map((c,j)=>'<stop offset="'+j/(stops[i].length-1)+'" stop-color="'+c+'"/>').join('')+'</linearGradient></defs>'+box(x,129,576,17,'url(#g'+i+')',3);
   for(let j=0;j<=4;j++)s+=txt(x+144*j,178,+(ranges[i][0]+(ranges[i][1]-ranges[i][0])*j/4).toFixed(2),22,muted,j===0?'start':j===4?'end':'middle');
   for(let k=0;k<3;k++){
    let y=245+k*263;
    if(!i)s+=txt(21,y-15,names[chosen[k]],26,colors[k],'start',700);
    s+='<image x="'+x+'" y="'+y+'" width="576" height="192" href="data:image/png;base64,'+png(slices[k],i,ranges[i],stops[i])+'"/>';
   }
 }
 s+=txt(22,1006,'灰色为固体掩码。温度列包含铝材内部温度。每幅图按原始格点绘制，三种布局共用各列色标。',22,muted);
 fig('sections','相同物理高度的时均风速、温度与湍流强度',1034,s,1800);
}
export function figures(){geometry();matrix();trade();maps();along();grid()}
