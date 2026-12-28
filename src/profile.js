// Cross-section integrals use the time-mean field, even when the viewer
// is showing the last instantaneous velocity snapshot. Signed flux includes backflow.
export function profile(field){
 const {X,Y,r,buf,info}=field;
 const data=Array.from({length:X},(_,i)=>({x:(i+.5)/r-64,flow:0,top:0,heat:0,n:0,ti:0,p:0}));
 let j=0;
 for(let z=0;z<48*r;z++)for(let y=0;y<Y;y++)for(let x=0;x<X;x++,j+=9){
   let ux=buf[j]/1024;
   if(!ux&&!buf[j+1]&&!buf[j+2]&&!buf[j+3]&&!buf[j+4]&&!buf[j+5]&&!buf[j+6])continue;
   const c=data[x];
   c.flow+=ux;
   if(y>=24*r)c.top+=ux;
   c.heat+=ux*buf[j+8]/100;
   c.ti+=buf[j+3]/8192;
   c.p+=buf[j+7]/64;c.n++;
 }
 for(const c of data){
   c.heat/=c.flow;
   c.ti*=100/c.n;
   c.p=c.p/c.n+info.dp*(8-c.x)/144;
   c.fraction=100*c.top/c.flow;
   c.flow*=.001/(r*r);c.top*=.001/(r*r);
 }
 return data;
}
export function plotProfile(canvas,points,mode,index){
 const ctx=canvas.getContext('2d');
 const [W,H]=[canvas.width,canvas.height],left=94,right=W-42,top=52,bottom=H-50;
 const toX=x=>left+(x+64)*(right-left)/144;
 const vals=points.map(c=>c[mode]);
 const min=Math.floor(Math.min(...vals)*2)/2,max=Math.ceil(Math.max(...vals)*2)/2+.1;
 const toY=y=>bottom-(y-min)*(bottom-top)/(max-min);
 const color={heat:'#ffab6a',fraction:'#51e2cd',ti:'#77abff',p:'#c4a4ff'}[mode];
 ctx.clearRect(0,0,W,H);
 ctx.fillStyle='#1c3042';ctx.fillRect(toX(-32),top,toX(32)-toX(-32),bottom-top);
 ctx.fillStyle='#91acbf';ctx.font='22px system-ui';ctx.textAlign='center';ctx.fillText('鳍片区',toX(0),32);
 ctx.lineWidth=1.5;
 for(let i=0;i<=4;i++){
    let val=min+i*(max-min)/4,y=toY(val);
    ctx.strokeStyle='#364958';ctx.beginPath();ctx.moveTo(left,y);ctx.lineTo(right,y);ctx.stroke();
    ctx.textAlign='right';ctx.fillText(val.toFixed(1),left-12,y+8)
 }
 ctx.textAlign='center';
 for(let x=-64;x<=80;x+=16)ctx.fillText(String(x),toX(x),H-12);
 ctx.beginPath();ctx.strokeStyle=color;ctx.lineWidth=4;
 for(let i=0;i<points.length;i++){
   let x=toX(points[i].x),y=toY(vals[i]);
   if(i)ctx.lineTo(x,y);else ctx.moveTo(x,y);
 }
 ctx.stroke();
 const x=toX(points[index].x),y=toY(vals[index]);
 ctx.strokeStyle='#e5f4ff';ctx.lineWidth=2;ctx.setLineDash([6,6]);ctx.beginPath();ctx.moveTo(x,top);ctx.lineTo(x,bottom);ctx.stroke();ctx.setLineDash([]);
 ctx.fillStyle=color;ctx.beginPath();ctx.arc(x,y,8,0,Math.PI*2);ctx.fill();ctx.stroke();
}
