// Dumbbell plots on a common scale per metric. Values are computed from raw
// measurements, including the cases where interpolation beats the fit.
export function draw(samples,{fit,linear,power,ambient}){
  const a='#007c75',b='#c26831',ink='#132e40',muted='#506878';
  const label=(x,y,str,color=ink,size=16,anchor='start',bold=400)=>
    `<text x="${x}" y="${y}" fill="${color}" font-size="${size}" text-anchor="${anchor}" font-weight="${bold}">${str}</text>`;
  const line=(x,y,x2,y2,color='#d9e4e8',w=1)=>`<path d="M${x} ${y} L${x2} ${y2}" stroke="${color}" stroke-width="${w}"/>`;
  const dot=(x,y,c)=>`<circle cx="${x}" cy="${y}" r="5.5" fill="${c}" stroke="white" stroke-width="1.3"/>`;
  let svg=`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1080 698" width="1080" height="698" font-family="system-ui, PingFang SC, sans-serif">
<rect width="1080" height="698" rx="16" fill="#f7fafb"/>`;
  svg+=label(32,46,'未参与拟合的 14 组风洞复算',ink,26,'start',700)+dot(745,39,a)+label(759,45,'拟合公式')+dot(887,39,b)+label(901,45,'分段线性插值');
  svg+=label(32,79,`标准网格 0.5 mm   /   ${power} W   /   ${ambient} °C   /   参照值来自 Rust + WebGPU   /   数值越小越好`,muted);
  svg+=label(32,126,'风速',muted)+label(115,126,'布局代码',muted);
  samples.forEach((s,i)=>{
    const y=187+31*i+(i>6?20:0);
    if(i%7===0)svg+=label(32,y+5,s.speed+' m/s',ink,16,'start',650);
    svg+=label(115,y+5,s.layout,muted);
  });
  svg+=line(32,413,1048,413);
  for(const [k,left,title,metric] of [['T',259,'热点绝对误差 · °C','maeC'],['P',691,'压降绝对百分比误差 · %','mapePaPercent']]){
    const error=(s,m)=>k==='T'?Math.abs(s[m+k]-s.peak):100*Math.abs(s[m+k]/s.dp-1);
    const values=samples.map(s=>[error(s,'fit'),error(s,'linear')]);
    const max=Math.max(4,Math.ceil(Math.max(...values.flat())/4)*4);
    svg+=label(left,126,title,ink,19,'start',650);
    for(let j=0;j<=4;j++){
      const x=left+j*86;
      svg+=label(x,159,j*max/4,muted,15,'middle')+line(x,167,x,629);
    }
    values.forEach(([u,v],i)=>{
      const y=187+i*31+(i>6?20:0),x=left+344*u/max,z=left+344*v/max;
      svg+=line(x,y,z,y,'#b3c7ce',2.5)+dot(z,y,b)+dot(x,y,a);
    });
    svg+=label(left,666,'平均',muted)+label(left+54,666,fit[metric].toFixed(2),a,20,'start',700)+label(left+155,666,linear[metric].toFixed(2),b,20,'start',700);
  }
  return svg+'</svg>\n';
}
