import {editor} from './editor.js';
import {editorView} from './editor-view.js';
import {selectSink} from './selector.js';
import {computePanel,localFields,engine} from './compute.js';
import {examples} from './model.js';
import {ArrowLeft,Undo2,Redo2,FolderOpen,PencilRuler,createElement,Cpu,BookOpen,Download,Wind,Thermometer,Activity,Waves,Gauge,Box,Plus,Minus,Camera,Maximize,Eye,ChevronDown,Mouse,Pause,Play,MoveRight,Layers,ScanLine,ScanSearch,ChartNoAxesColumn,Grid2X2,ChevronRight,Layers3,RotateCcw,SlidersHorizontal,Info,X,Trophy,Waypoints,Blend,Focus} from 'lucide';
import {Vector3} from 'three/webgpu';
import {Field,TYPES,fields,CASES,bounds} from './field.js';
import {initScene} from './scene.js';
import {profile,plotProfile} from './profile.js';
const icons={back:ArrowLeft,undo:Undo2,redo:Redo2,open:FolderOpen,design:PencilRuler,cpu:Cpu,book:BookOpen,download:Download,wind:Wind,temp:Thermometer,wave:Waves,gauge:Gauge,box:Box,plus:Plus,minus:Minus,camera:Camera,full:Maximize,eye:Eye,chev:ChevronDown,mouse:Mouse,pause:Pause,play:Play,stream:Wind,dir:MoveRight,ghost:Blend,slice:ScanLine,expand:Focus,chart:ChartNoAxesColumn,pulse:Activity,grid:Grid2X2,right:ChevronRight,layers:Layers3,reset:RotateCcw,controls:SlidersHorizontal,info:Info,x:X,cup:Trophy};
const $=id=>document.getElementById(id),all=s=>document.querySelectorAll(s);
function icon(id){let el=createElement(icons[id]);el.classList.add('lucide');return el}
$('studio').innerHTML=editorView;
all('[data-i]').forEach(n=>n.replaceWith(icon(n.dataset.i)));
const $dialog=document.querySelector('dialog'),article=document.querySelector('article');
const fmt=(x,n=1)=>x.toFixed(n),pct=x=>fmt(x*100,2)+'%',txt=(id,v)=>$(id).textContent=v;
const defaults={layout:'plate4',speed:2,power:65,ambient:25,slice:false,xray:false,arrows:true,streams:true,frame:false,mode:'speed',fine:false,playing:true};
let distribution;
let state={...defaults},api={},sim,field,current,probe,pending=0,lastToast;
function toast(message){clearTimeout(lastToast);$('toast').hidden=false;txt('toast',message);lastToast=setTimeout(()=>$('toast').hidden=true,3400)}
function dialog(title,html){txt('dtitle',title);article.innerHTML=html;if(!$dialog.open)$dialog.showModal()}
$('close').onclick=()=>$dialog.close();
$dialog.addEventListener('click',e=>{if(e.target===$dialog&&e.offsetX<0)$dialog.close()});
async function getCases(){
 const meta=await fetch('cases.json',{cache:'no-cache'});api=await meta.json();
 api.map=Object.fromEntries(api.cases.map(c=>[c.id,c]));
}
const std=()=>state.layout+'-'+state.speed;
const temp=rise=>state.ambient+rise*state.power/100;
const layoutName=c=>({plate:'直板',offset:'错列',pin:'方针'})[c.mode]+' '+(c.pitch-(c.mode==='pin'?3:1))+' mm';
const label=c=>TYPES[c.mode]+' · '+layoutName(c).split(' ').slice(1).join(' ');
const openCompute=computePanel({dialog,close:()=>$dialog.close(),label,toast,onResult:c=>{
  choose(c.mode+c.pitch,c.speed,c.res===4,true);
  toast(engine(c)+' · '+fmt(c.seconds)+' 秒 · 仅在本页保留');
}});
$('selectSink').onclick=()=>selectSink({dialog,layoutName,openCompute,state,limit:$('budget').valueAsNumber||0});
$('run').onclick=()=>openCompute(current,true);
const available=c=>!api.included||api.included.includes(c.id);
function reference(){
 const ref=api.map[current.id]||api.map[std()];
 if(ref&&available(ref))choose(state.layout,state.speed,ref.res===4,false);
 else choose('plate4',2,false,false);
}
function glyph(m){
 let svg='<svg viewBox="0 0 80 56" fill="none" aria-hidden="true">';
 const point=(x,y,z)=>[40+(x-z)*.89,20+(x+z)*.398-y];
 function face(arr,opacity){svg+='<polygon points="'+arr.map(p=>point(...p).join(',')).join(' ')+'" stroke="currentColor" stroke-width=".85" fill="currentColor" fill-opacity="'+opacity+'" stroke-linejoin="round"/>'}
 function block(x,z,w,d,h,y=0){
   face([[x,z+d,y],[x+w,z+d,y],[x+w,z+d,h],[x,z+d,h]],.25);
   face([[x+w,z,y],[x+w,z+d,y],[x+w,z+d,h],[x+w,z,h]],.1);
   face([[x,z,h],[x+w,z,h],[x+w,z+d,h],[x,z+d,h]],.55)
 }
 block(0,0,40,40,0,-3);
 if(m==='plate'){for(let i=2;i<40;i+=7)block(1,i,38,1.6,16)}
 if(m==='offset'){for(let z=0;z<5;z++)for(let i=0;i<3;i++)block(1+i*13,1+7*z+i%2*3,10.7,1.7,15)}
 if(m==='pin'){for(let i=2;i<40;i+=9)for(let j=2;j<40;j+=9)block(j,i,3,3,15)}
 return svg+'</svg>';
}
for(let [t,name] of Object.entries(TYPES)){
 const el=document.createElement('button');el.dataset.type=t;el.innerHTML=glyph(t)+name;
 el.onclick=()=>choose(t==='pin'?'pin6':t+([4,6].includes(current.pitch)?current.pitch:4));$('types').append(el)
}
function controls(){
 const {mode,pitch}=current;
 all('#types button').forEach(b=>b.classList.toggle('sel',b.dataset.type===mode));
 const pitches={plate:[3,4,6,8],offset:[4,6],pin:[6]}[mode];
 $('gaps').replaceChildren();
 for(let p of pitches){
   const b=document.createElement('button');b.textContent=p-(mode==='pin'?3:1);b.classList.toggle('sel',p===pitch);b.onclick=()=>choose(mode+p);$('gaps').append(b)
 }
 txt('gapLabel',mode==='pin'?'横向净间距':'净间距');
 txt('dimensions',({plate:48/pitch+' 片 · 厚 1 mm',offset:'4 排 · 厚 1 mm',pin:'8 × 8 针 · 宽 3 mm'})[mode]+' · 高 24 mm · 铝');
 document.querySelector('#speeds [data-custom]')?.remove();
 if(!Number.isInteger(state.speed)){
   const b=document.createElement('button');
   b.dataset.custom='';b.dataset.v=state.speed;b.textContent=state.speed;b.onclick=()=>openCompute(current);
   $('speeds').append(b);
 }
 all('#speeds button').forEach(b=>b.classList.toggle('sel',+b.dataset.v===state.speed));
 all('#frames button').forEach(b=>b.classList.toggle('sel',+b.dataset.v===+state.frame));
 all('#modes button').forEach(b=>b.classList.toggle('sel',b.dataset.mode===state.mode));
 for(const k of ['slice','arrows','xray','streams'])$(k).classList.toggle('active',state[k]);
 for(const k of ['xray','streams','play','rate'])$(k).disabled=state.slice;
 $('planes').hidden=!state.slice;
 $('turb').hidden=state.mode!=='ti'||state.slice;
 $('hint').hidden=state.slice;
 $('play').replaceChildren(icon(state.playing?'pause':'play'));
 $('play').title=state.playing?'暂停流线':'播放流线';
 txt('res',(current.backend?'Wasm · ':'')+1/current.res+' mm');
 txt('cells',current.cells.toLocaleString('en-US')+' 网格 · '+current.samples+' 次采样');
 for(let k of ['power','ambient']){$(k).value=state[k];slider($(k))}
 readouts();
}
function slider(el){el.style.setProperty('--pct',pct((el.value-el.min)/(el.max-el.min)))}
function readouts(){
 txt('peak',fmt(temp(current.rise)));txt('dp',fmt(current.dp));txt('rth',fmt(current.rise/100,3));txt('out',fmt(temp(current.out)));
 txt('powerTxt',state.power+' W');txt('ambientTxt',state.ambient+' °C');
 legend();compare();if(probe)showProbe(probe,probe.slice);
}
function legend(){
 let mode=state.mode,field=fields[mode];
 txt('lname',field.name+(mode==='speed'&&state.frame?' · 瞬时':''));txt('lunit',field.unit);
 $('ramp').style.background='linear-gradient(90deg,'+field.colors.join(',')+')';
 const [lo,hi]=bounds(current,mode);
 $('ticks').innerHTML=Array.from({length:5},(_,i)=>{
    let v=lo+(hi-lo)*i/4;
    if(mode==='heat')v=temp(v);if(mode==='ti')v*=100;
    return '<span>'+fmt(v,Math.abs(v)>=10?0:1)+'</span>'
 }).join('');
}
function listCases(){
 if(current.backend){
   return CASES.map(k=>k===state.layout?current:localFields.get(k+'-'+state.speed+(state.fine?'x':''))?.meta).filter(Boolean);
 }
 return CASES.map(k=>api.map[k+'-'+state.speed+(state.fine?'x':'')]).filter(Boolean);
}
function compare(){
 const items=listCases(),limit=+$('budget').value;
 const winner=items.filter(c=>c.dp<=limit).sort((a,b)=>a.rise-b.rise)[0];
 const highest=Math.max(...items.map(c=>temp(c.rise)));
 txt('best',state.fine?'加密网格 · 已复算 '+items.length+'/7 组':winner?'初筛最低温 · '+layoutName(winner):'暂无满足压降上限的方案');
 if(state.fine&&winner&&items.length>1)txt('best','加密 '+items.length+' 组 · 限压内最低温 '+layoutName(winner));
 if(current.backend)txt('best','本页求解 '+items.length+'/7 组 · '+(winner?(items.length>1?'限压内最低温 '+layoutName(winner):'再算一组可对比'):'全部超压'));
 else if(api.included)txt('best','Metal 参考 · '+(winner?'限压内最低温 '+layoutName(winner):'全部超压'));
 if(winner&&items.length>1)$('best').prepend(icon('cup'));
 const fineCount=CASES.filter(k=>api.map[k+'-'+state.speed+'x']).length;
 $('switchGrid').hidden=!fineCount;
 txt('switchGrid',state.fine?'标准网格 · 7 组':'加密网格 · '+fineCount+' 组');
 $('switchGrid').onclick=()=>{
   if(state.fine)choose(state.layout,state.speed,false);
   else choose(api.map[std()+'x']?state.layout:CASES.find(k=>api.map[k+'-'+state.speed+'x']),state.speed,true)
 };
 if(current.backend){
   $('switchGrid').hidden=false;txt('switchGrid','返回参考库');$('switchGrid').onclick=reference;
 }
 const cards=$('cards');cards.replaceChildren();
 const slots=current.backend?CASES.map(k=>items.find(c=>c.mode+c.pitch===k)||k):items;
 for(const c of slots){
    if(typeof c==='string'){
       const add=document.createElement('button');
       add.className='empty';
       add.innerHTML='<span>'+layoutName({mode:c.slice(0,-1),pitch:+c.slice(-1)})+'</span><span>＋ 求解</span><small>'+state.speed+' m/s</small>';
       add.onclick=()=>choose(c,state.speed,state.fine);cards.append(add);
       continue;
    }
    let b=document.createElement('button'),over=c.dp>limit;
    b.className=c.id===current.id?'sel':'';
    b.title=label(c)+' · 最高温度 '+fmt(temp(c.rise))+' °C · 压降 '+fmt(c.dp,2)+' Pa';
    b.innerHTML='<span>'+layoutName(c)+'</span><span><b>'+fmt(temp(c.rise))+'</b> <small>°C</small></span><span class="bar"><i style="width:'+pct(temp(c.rise)/highest)+'"></i></span><small class="dp '+(over?'over':'')+'">'+fmt(c.dp)+' Pa'+(over?' ↑':'')+'</small>';
    if(c===winner&&items.length>1){const svg=icon('cup');svg.classList.add('mark');b.append(svg)}
    if(!c.backend&&!available(c))b.title+=' · 点击在浏览器复算';
    b.onclick=()=>choose(c.mode+c.pitch,c.speed,state.fine);
    cards.append(b)
 }

}
async function choose(layout,speed=state.speed,fine=state.fine&&(!!current?.backend||!!api.map[layout+'-'+speed+'x']),browser=!!current?.backend){
 const key=layout+'-'+speed;
 const local=browser&&localFields.get(key+(fine?'x':''));
 const ref=api.map[key+(fine?'x':'')];
 if((browser&&!local)||(!browser&&ref&&!available(ref))){
   openCompute({mode:layout.slice(0,-1),pitch:+layout.slice(-1),speed,res:fine?4:2});return;
 }
 if(!browser&&!current?.backend&&state.fine&&!fine&&(layout!==state.layout||speed!==state.speed))toast('该布局暂无加密结果，已切换至标准网格');
 const ticket=++pending;
 let c=local?.meta||ref;
 if(!c){await getCases();c=api.map[layout+'-'+speed+(fine?'x':'')]}
 if(ticket!==pending)return;
 if(!c){$('loading').hidden=true;toast('这组流场还没有计算完成');return}
 $('loading').hidden=false;
 try{
    let buf=local?await local.blob.arrayBuffer():await (await fetch('data/'+c.id+'.bin')).arrayBuffer();
    if(ticket!==pending)return;
    field=new Field(c,buf);field.frame=state.frame?4:0;
    current=c;distribution=profile(field);
    txt('bypassTxt','中部旁通 '+fmt(distribution[64*c.res].fraction)+'% · 沿程曲线');
    Object.assign(state,{layout,speed,fine});
    $('isoLevel').max=Math.max(2,Math.floor(c.tiMax*100));$('isoLevel').value=Math.max(2,Math.round(c.tiMax*55));showProbe(null);sim.load(field);sim.mode(state.mode);updateIso();controls();
    setCut($('axis').value,true);if(state.slice)sliceView(false);
    if($('views').value==='inside')sim.view('inside');
    document.body.dataset.case=c.id;
    document.body.dataset.source=c.backend?'browser':'metal';
    $('design').disabled=$('run').disabled=false;
 }catch(err){console.error(err);toast('流场加载失败，请刷新重试')}
 finally{if(ticket===pending)$('loading').hidden=true}
}
function updateIso(){
    const n=+$('isoLevel').value;
    slider($('isoLevel'));txt('threshold',n+'%');
    $('isoLevel').disabled=!$('isoOn').checked;
    sim.contour($('isoOn').checked,n/100)
}
let drawIso;
$('isoLevel').oninput=()=>{txt('threshold',$('isoLevel').value+'%');slider($('isoLevel'));clearTimeout(drawIso);drawIso=setTimeout(updateIso,70)};
$('isoOn').onchange=updateIso;
function showProbe(point,slice=false){
 probe=point;$('probe').hidden=!probe;if(!point)return;
 probe.slice=slice;
 const {x,y,z}=probe,solid=!slice||field.solid(x,y,z),v=field.get(x,y,z);
 let data=[['温度',fmt(temp(solid?field.temp(x,y,z):v[3]),2)+' °C']];
 if(!solid)data.push(['风速',fmt(v[6],2)+' m/s'],['湍流强度',pct(v[4])],['相对静压',fmt(v[5],2)+' Pa']);
 const el=$('probe');
 el.innerHTML='<div class="row"><strong>'+(solid?'铝材':'空气')+'探针</strong><button title="关闭探针"></button></div><div>'+[x,y,z].map(a=>fmt(a,1)).join(' / ')+' mm</div>'+data.map(([k,v])=>'<div class="row">'+k+'<b>'+v+'</b></div>').join('');
 el.querySelector('button').append(icon('x'));el.querySelector('button').onclick=()=>showProbe(null)
}
function view(name){$('views').value=name;sim.view(name);$('focus').classList.toggle('active',name==='channel'||name==='inside')}
function sliceView(move=true){
 showProbe(null);
 let a=$('axis').value,c=+$('cut').value;
 txt('pos',fmt(c,current.res===4?3:2)+' mm');slider($('cut'));
 sim.section(state.slice,a,c);
 if(move)view(state.slice?{y:'top',z:'side',x:'end'}[a]:'iso');
}
function setCut(a,preserve=false){
 const step=1/current.res;
 const [l,h,v]={x:[-64,80,10],y:[0,28,12],z:[-24,24,0]}[a];
 const value=preserve?Math.floor(+$('cut').value/step)*step+step/2:v+step/2;
 Object.assign($('cut'),{min:l+step/2,max:h-step/2,step,value});
}
$('axis').onchange=()=>{
 setCut($('axis').value);sliceView()
};
$('cut').oninput=()=>sliceView(false);
for(let k of ['power','ambient'])$(k).oninput=e=>{state[k]=+e.target.value;slider(e.target);readouts()};
$('budget').oninput=()=>{if(current)compare()};
for(let b of all('#speeds button'))b.onclick=()=>choose(state.layout,+b.dataset.v);
for(let b of all('#frames button'))b.onclick=()=>{state.frame=!!+b.dataset.v;sim.frame(state.frame);controls()};
for(let b of all('#modes button'))b.onclick=()=>{state.mode=b.dataset.mode;sim.mode(state.mode);controls()};
for(let k of ['slice','xray','streams','arrows'])$(k).onclick=()=>{
 state[k]=!state[k];if(k==='slice')sliceView();else sim[k](state[k]);controls()
};
$('play').onclick=()=>{state.playing=!state.playing;sim.play(state.playing);controls()};
$('rate').onchange=e=>sim.rate(+e.target.value);
$('views').onchange=e=>{if(state.slice){state.slice=false;sliceView(false);controls()}view(e.target.value)};
$('resetView').onclick=()=>{$('views').value='iso';$('views').onchange({target:$('views')})};
$('focus').onclick=()=>{if(state.slice){state.slice=false;sliceView(false);controls()}view($('views').value==='channel'?'iso':'channel')};
$('zoomIn').onclick=()=>sim.zoom(.76);$('zoomOut').onclick=()=>sim.zoom(1.3);
$('full').onclick=()=>{$('stage').classList.toggle('max')};
window.addEventListener('keydown',e=>{
 if(!$('studio').hidden)return;
 if(e.key==='Escape')$('stage').classList.remove('max');
 if(e.code==='Space'&&!$dialog.open&&e.target===document.body){e.preventDefault();$('play').click()}
});
$('reset').onclick=()=>{
 state={...defaults};$('isoOn').checked=true;$('budget').value=30;$('rate').value=1;sim.rate(1);sim.play(true);sim.streams(true);sim.arrows(true);sim.xray(false);
 $('axis').value='y';$('axis').onchange();view('iso');choose('plate4',2,false,false);
};
$('bypass').onclick=$('profile').onclick=()=>{
 const rows=distribution.map(c=>({...c,heat:temp(c.heat)}));
 const vars={fraction:['顶部旁通','%'],heat:['混合温度','°C'],ti:['湍流强度','%'],p:['截面静压','Pa']};
 dialog('沿程曲线 · '+layoutName(current),'<p>风沿 X 轴从左向右流动。阴影标出鳍片区，拖动图表下的滑块可读取任一截面。</p><div class="options" id="curves">'+Object.entries(vars).map(([k,[name]])=>'<button data-curve="'+k+'">'+name+'</button>').join('')+'</div><canvas id="chart" width="1040" height="414"></canvas><input type="range" aria-label="沿程截面位置" min="0" max="'+(rows.length-1)+'" id="station" value="'+64*current.res+'"><div class="row" id="curveInfo"></div><p id="explain"></p><div class="row"><button class="primary" id="locate">查看此截面</button><button id="curveCSV">导出沿程 CSV</button></div>');
 let kind='fraction';
 function draw(){
    let j=+$('station').value,row=rows[j];
    slider($('station'));
    all('#curves button').forEach(b=>b.classList.toggle('sel',b.dataset.curve===kind));
    plotProfile($('chart'),rows,kind,j);
    $('curveInfo').innerHTML='<span>X = '+fmt(row.x,3)+' mm</span><span class="grow"></span><strong>'+vars[kind][0]+' '+fmt(row[kind],2)+' '+vars[kind][1]+'</strong>';
    txt('explain',({fraction:'24 至 28 mm 高度区间内的净流量占比。此处顶部流量 '+fmt(row.top,3)+' L/s，全截面流量 '+fmt(row.flow,3)+' L/s。',heat:'用时均轴向速度加权的空气温度，回流按负流量计。',ti:'该截面流体格点的湍流强度算术平均值，参考速度为来流速度。',p:'该截面流体格点的时均相对静压算术平均值。'})[kind]);
 }
 all('#curves button').forEach(b=>b.onclick=()=>{kind=b.dataset.curve;draw()});
 $('station').oninput=draw;draw();
 $('locate').onclick=()=>{
    $dialog.close();state.slice=true;$('axis').value='x';$('axis').onchange();
    $('cut').value=rows[+$('station').value].x;
    sliceView();controls();
 };
 $('curveCSV').onclick=()=>csv([['x_mm','net_L_s','top_L_s','bypass_percent','Tmix_C','TI_percent','p_Pa'],...rows.map(c=>[c.x,c.flow,c.top,c.fraction,c.heat,c.ti,c.p].map(v=>fmt(v,5)))],'profile')
};
function download(blob,name){const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),4000)}
$('snap').onclick=async()=>{
 const source=await createImageBitmap(await sim.capture());
 const canvas=document.createElement('canvas'),w=canvas.width=source.width,h=canvas.height=source.height;
 const ctx=canvas.getContext('2d'),bg=ctx.createRadialGradient(.51*w,.43*h,0,.51*w,.43*h,w*.69);
 bg.addColorStop(0,'#1a2d42');bg.addColorStop(1,'#070f19');ctx.fillStyle=bg;ctx.fillRect(0,0,w,h);ctx.drawImage(source,0,0);
 const scale=Math.max(.58,Math.min(w/920,h/530));ctx.scale(scale,scale);
 ctx.fillStyle='#091420d9';ctx.fillRect(0,0,w/scale,58);ctx.fillRect(0,h/scale-54,w/scale,54);
 ctx.fillStyle='#59e6d8';ctx.font='bold 18px system-ui';ctx.fillText('FinLab   /   '+label(current),18,24);
 ctx.font='12px system-ui';ctx.fillStyle='#bad0dc';ctx.fillText(current.speed+' m/s    '+state.power+' W    '+state.ambient+' °C    Δx '+(1/current.res)+' mm    '+(state.slice?$('axis').value.toUpperCase()+' = '+$('pos').value:state.frame?'瞬时速度':'时均速度'),18,45);
 ctx.font='bold 15px system-ui';ctx.textAlign='right';ctx.fillStyle='white';ctx.fillText('Tmax '+fmt(temp(current.rise))+' °C  /  Δp '+fmt(current.dp)+' Pa',w/scale-18,32);
 ctx.textAlign='left';const gradient=ctx.createLinearGradient(18,0,254,0),stops=fields[state.mode].colors;
 stops.forEach((c,i)=>gradient.addColorStop(i/(stops.length-1),c));
 ctx.fillStyle=gradient;ctx.fillRect(18,h/scale-39,236,6);ctx.fillStyle='white';ctx.font='12px system-ui';
 Array.from($('ticks').children).forEach((e,i)=>ctx.fillText(e.innerText,17+i*55,h/scale-13));
 ctx.fillText(fields[state.mode].name+'  '+fields[state.mode].unit,275,h/scale-28);
 ctx.textAlign='right';ctx.fillStyle='#c3d1df';ctx.fillText(engine(current)+' · '+current.cells.toLocaleString()+' 格点',w/scale-18,h/scale-22);
 download(await new Promise(r=>canvas.toBlob(r)),'FinLab-'+current.id+'-'+state.mode+'.png')
};
$('export').onclick=()=>{
 dialog('导出实验数据','<p>当前风速 '+current.speed+' m/s，功率 '+state.power+' W，进风 '+state.ambient+' °C。对比表仅包含同一网格尺寸的'+(current.backend?'浏览器计算结果':'Metal 参考结果')+'。</p><button class="primary" id="csv">下载布局对比 CSV</button><button class="primary" id="sectionCSV">下载当前剖面 CSV</button><p>未打开剖面时，导出上次选定的位置。标准网格默认高度 12.25 mm。静压以周期压力场的均值为参考，叠加驱动压降。</p><button class="primary" id="features">导出模型样本 JSON</button><p>包含布局、风速、网格、热阻、压降和计算来源。'+(current.backend?'收录本标签页保留的全部复算。':'收录当前参考库的全部工况。')+'</p><div class="simButtons"><button class="primary" id="fieldMeta">当前场 JSON</button><button class="primary" id="fieldBin">当前场 BIN</button></div>');
 const basename=current.id+'-'+(current.backend||'metal');
 const json=(v,name)=>download(new Blob([JSON.stringify(v,null,2)],{type:'application/json'}),name+'.json');
 $('features').onclick=()=>json(examples(current.backend?[...localFields.values()].map(v=>v.meta):api.cases),'FinLab-features');
 $('fieldMeta').onclick=()=>json(current,basename);
 $('fieldBin').onclick=()=>download(new Blob([field.buf],{type:'application/octet-stream'}),basename+'.bin');
 $('csv').onclick=()=>{
    const a=[['算例','布局','网格mm','净距mm','风速m/s','功率W','进风温度°C','最高温度°C','出口混合温度°C','热阻K/W','压降Pa','压降上限Pa','是否限压内','流量最大偏差%','热量偏差%','计算来源']];
    for(let c of listCases())a.push([c.id,TYPES[c.mode],1/c.res,c.pitch-(c.mode==='pin'?3:1),c.speed,state.power,state.ambient,fmt(temp(c.rise),3),fmt(temp(c.out),3),fmt(c.rise/100,5),fmt(c.dp,4),+$('budget').value,c.dp<=+$('budget').value?'是':'否',fmt(c.massErr*100,3),fmt(c.energyErr*100,3),engine(c)]);
    csv(a,'comparison')
 };
 $('sectionCSV').onclick=()=>{
   let a=[['x_mm','y_mm','z_mm','material','temperature_C','vx_m_s','vy_m_s','vz_m_s','TI_percent','p_Pa','frame']];
   let axis=$('axis').value,pos=+$('cut').value,r=current.res;
   let axisValues=(name,start,n)=>axis===name?[pos]:Array.from({length:n*r},(_,i)=>start+(i+.5)/r);
   for(let z of axisValues('z',-24,48))for(let y of axisValues('y',0,28))for(let x of axisValues('x',-64,144)){
      let v=field.get(x,y,z),solid=field.solid(x,y,z);
      a.push([x,y,z,solid?'Al':'air',fmt(temp(solid?field.temp(x,y,z):v[3]),3),...(solid?['','','','','']:[fmt(v[0],4),fmt(v[1],4),fmt(v[2],4),fmt(v[4]*100,3),fmt(v[5],3)]),state.frame?'instant':'mean']);
   }
   csv(a,axis+pos)
 }
};
function csv(a,s){download(new Blob(['\ufeff',a.map(r=>r.join(',')).join('\r\n')],{type:'text/csv;charset=utf-8'}),'FinLab-'+current.id+'-'+(current.backend?current.backend+'-':'')+s+'.csv')}
$('help').onclick=()=>dialog('实验说明','<p><strong>快速选型</strong><br>用 21 组标准网格结果拟合的公式预选布局。选型窗口可独立调节压降和风速，可选每档 0.1 m/s 的降速搜索。≈ 表示与限值的相对距离不超过留出集最大压降相对误差。选型不会替换三维流场。</p><p><strong>在浏览器中复算</strong><br>初始显示 Metal 参考库。点击顶部「浏览器求解」，选布局和风速后开始。Wasm 结果在本页单独比较。切换布局可继续求解，「返回参考库」切回预计算数据。</p><p><strong>如何找出合适的布局</strong><br>设定风速、热源功率、进风温度和可用压降。奖杯标出相同风速与网格下，未超压且铝材热点温度最低的方案。橙色 ↑ 表示超压。网格误差可能改变次序，接近时应逐个加密复算。</p><p><strong>观察气流</strong><br>拖动旋转，右键平移，滚轮或双指缩放。选择「流道」放大鳍片，视角菜单可进入流道内部。点击金属测温，打开剖面后可取样空气。坐标单位为 mm，原点位于底板上表面中心，风沿 +X，Y 为高度。</p><p><strong>读懂流场</strong><br>流线从计算速度场积分得到，光脉冲为慢放示踪。瞬时模式使用末帧速度。湍流强度为三分量速度波动均方根除以 √3 和来流速度。半透明等值面表示湍流强度达到所选阈值的边界，按 0.5 mm 显示。温度与静压使用时均工况，图例按当前算例缩放。湍流强度、压力及速度超出图例时使用端点色。</p><p><strong>试验段与热源</strong><br>144 × 48 × 28 mm 循环风道，顶部旁通 4 mm。64 × 48 × 4 mm 铝底板，底部中央 24 × 24 mm 均匀加热。来流速度为体积流量除以风道截面积。改变功率和进风温度按定物性线性换算。</p><p class="notice">结果用于方案初筛。没有绑定实际风扇曲线、接触热阻或芯片封装。网格敏感性和采样误差可在「实验读数」右上角查看。</p>');
async function quality(){
 if(!current.backend)await getCases();
 const c=current,coarse=api.map[std()],fine=api.map[std()+'x'];
 if(c.backend){
   const baseline=c.res===4?fine:coarse;
   const delta=baseline?'<p>同网格 Metal 参考值为 '+fmt(temp(baseline.rise),2)+' °C 和 '+fmt(baseline.dp,2)+' Pa。本次最高温差 '+fmt(temp(c.rise)-temp(baseline.rise),3)+' °C，压降差 '+pct(c.dp/baseline.dp-1)+'。</p>':'<p>当前风速没有同网格 Metal 参考值。</p>';
   dialog('浏览器计算检查','<p><strong>'+label(c)+' · '+c.speed+' m/s</strong><br>Rust / '+engine(c)+' · '+fmt(c.seconds)+' 秒</p><p>网格 '+1/c.res+' mm，'+c.cells.toLocaleString('en-US')+' 格点，'+c.steps+' 步，采样 '+c.samples+' 次。模拟时长 '+fmt(c.duration*1000)+' ms。</p><table><tr><th>流量偏差</th><th>热量偏差</th><th>压降漂移</th></tr><tr><td>'+pct(c.massErr)+'</td><td>'+pct(c.energyErr)+'</td><td>'+pct(c.drift)+'</td></tr></table>'+delta+'<p class="notice">后端间差异不等同于网格误差。切换网格复算同一工况，检查排名是否稳定。</p><button class="primary" id="returnRef">返回参考库</button>');
   $('returnRef').onclick=()=>{$dialog.close();reference()};
   return;
 }
 let rows=[coarse,fine].filter(Boolean).map(d=>'<tr><td>'+1/d.res+' mm</td><td>'+fmt(temp(d.rise),2)+' °C</td><td>'+fmt(d.dp,2)+' Pa</td><td>'+pct(d.massErr)+'</td></tr>').join('');
 dialog('网格与数值检查','<p><strong>'+label(c)+' · '+c.speed+' m/s</strong><br>Metal · D3Q19 正则化格子玻尔兹曼法，Smagorinsky 亚格子模型。空气与铝材采用稳态有限体积耦合传热。</p><table><tr><th>网格</th><th>最高温度</th><th>压降</th><th>流量偏差</th></tr>'+rows+'</table><p>当前 '+c.cells.toLocaleString('en-US')+' 个格点，推进 '+c.steps+' 步，物理时长 '+fmt(c.duration*1000,1)+' ms，后段采样 '+c.samples+' 次。前后半段平均压降相差 '+pct(c.drift)+'，空气带走热量与输入功率的偏差为 '+pct(c.energyErr)+'。</p><p class="notice">'+(fine?'加密后热阻变化 '+pct(fine.rise/coarse.rise-1)+'，压降变化 '+pct(fine.dp/coarse.dp-1)+'。':'当前方案尚未做网格加密。')+'薄鳍片附近的速度梯度和压降对网格敏感。流量与能量守恒不代表结果已经网格收敛。</p><button class="primary" id="fine"></button>');
 const btn=$('fine');
 if(fine){btn.textContent=state.fine?'切换至标准网格':'查看 0.25 mm 加密流场';btn.onclick=()=>{$dialog.close();choose(state.layout,state.speed,!state.fine)}}
 else if(api.job?.running){btn.textContent=api.job.id+' 计算中 · '+api.job.progress+'%';btn.disabled=true}
 else if(api.canSolve){
    btn.textContent='在本机复算 0.25 mm 网格';
    btn.insertAdjacentHTML('beforebegin','<p>约 1,239 万格点，将占用本机 GPU 数分钟及约 0.75 GB 磁盘空间。运行期间请保持本地服务开启。</p>');
    btn.onclick=async()=>{btn.disabled=true;await fetch('api/refine?id='+std(),{method:'POST',headers:{'X-FinLab':'refine'}});quality();watch()}
 }else btn.hidden=true
}
let timer;
function watch(){clearTimeout(timer);timer=setTimeout(async()=>{
 await getCases();if(api.job?.running){txt('res',api.job.progress+'%');if($dialog.open&&$('fine'))quality();watch()}
 else{txt('res',(current.backend?'Wasm · ':'')+1/current.res+' mm');toast(api.job?.error?'复算失败，请查看本地服务日志':'加密流场已生成，可在网格面板中查看');if($dialog.open&&$('fine'))quality()}
},4000)}
$('quality').onclick=$('details').onclick=quality;
function axes(){
 const marker=$('marker');
 marker.hidden=!probe;
 if(probe){
    let v=probe.clone().project(sim.camera);marker.hidden=Math.abs(v.z)>1;
    marker.style.left=(v.x+1)*50+'%';marker.style.top=(1-v.y)*50+'%';
 }
 const ctx=document.querySelector('#axes canvas').getContext('2d'),q=sim.camera.quaternion.clone().invert();
 ctx.clearRect(0,0,152,140);
 const items=[['X','#ff827d',new Vector3(1,0,0)],['Y','#66e0b5',new Vector3(0,1,0)],['Z','#69b5ff',new Vector3(0,0,1)]];
 for(let [s,col,d] of items){
    d.applyQuaternion(q);
    ctx.fillStyle=ctx.strokeStyle=col;ctx.lineWidth=3;ctx.beginPath();ctx.moveTo(76,70);ctx.lineTo(76+40*d.x,70-40*d.y);ctx.stroke();
    ctx.font='bold 20px Arial';ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillText(s,76+58*d.x,70-58*d.y);
 }
 ctx.fillStyle='#f6fafa';ctx.beginPath();ctx.arc(76,70,5,0,Math.PI*2);ctx.fill();
 requestAnimationFrame(axes)
}
(async()=>{
 try{
    const [,scene]=await Promise.all([getCases(),initScene($('scene'),showProbe)]);
    sim=scene;
    const openDesign=editor(sim);
    $('design').onclick=()=>{
      if(openCompute.busy()){toast('请先完成或取消浏览器求解');return}
      if(!current||!$('loading').hidden)return;
      openDesign(state,+$('budget').value);
    };
    txt('gpu',sim.renderer.backend.isWebGPUBackend?'WebGPU':'WebGL 2');axes();
    const fromUrl=api.map[new URLSearchParams(location.search).get('case')];
    if(fromUrl?.mode&&available(fromUrl))await choose(fromUrl.mode+fromUrl.pitch,fromUrl.speed,fromUrl.res===4);
    else {await choose('plate4',2);if(fromUrl?.mode)openCompute(fromUrl)}
    if(api.job?.running)watch();
 }catch(e){console.error(e);$('loading').innerHTML='<strong>无法启动渲染，请使用支持 WebGPU 或 WebGL 2 的浏览器打开本地服务。</strong>'}
})();
