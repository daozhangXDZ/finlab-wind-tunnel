import {CASES,Field,fields,bounds} from './field.js';
import {keys,checkDesign,designData,snap,template,plates,separate} from './design.js';
import {inverse,thermal} from './inverse.js';

const $=id=>document.getElementById(id);
const all=sel=>document.querySelectorAll('#studio '+sel);
const fmt=(v,n=1)=>v.toFixed(n);
const key=r=>r.mode+r.pitch;
const clamp=(v,min,max)=>Math.min(max,Math.max(min,v));
const piece=k=>$('piece'+k.toUpperCase());
const label=r=>({plate:'直板',offset:'错列',pin:'方针'})[r.mode]+' '+(r.pitch-(r.mode==='pin'?3:1))+' mm';
const instruction='在三维图上选片，拖动俯视图移动。坐标从底板左上角起算，步长 0.5 mm。';
const controls={speed:'edSpeed',power:'edPower',ambient:'edAir',limit:'edLimit',target:'edTarget'};
const arrayIds=['edCount','edThick','edHeight','edLength'];
const values=ids=>ids.map(id=>$(id).valueAsNumber);
function ranges(){
  for(const e of all('.edRange input')){
    $(e.id+'Out').textContent=e.value+' '+e.dataset.unit;
    e.style.setProperty('--pct',100*(e.value-e.min)/(e.max-e.min)+'%');
  }
}
function notify(message=''){
  $('edFeedback').textContent=message||instruction;
  $('edFeedback').classList.toggle('warn',!!message);
}
function map(fins,index){
  $('edMap').innerHTML='<defs><pattern id="edGrid" width="4" height="4" patternUnits="userSpaceOnUse"><path d="M4 0H0V4" stroke="#365064" fill="none" stroke-width=".18"/></pattern></defs>'+
    '<rect width="64" height="48" fill="url(#edGrid)"/><rect x="20" y="12" width="24" height="24" fill="#ffae5510" stroke="#cca064" stroke-dasharray="1 1" stroke-width=".22"/>'+
    fins.map(({x,z,l,w},i)=>`<rect data-piece="${i}" x="${x}" y="${z}" width="${l}" height="${w}" fill="${index===i?'#48e1d4':'#839db3'}" stroke="${index===i?'#c0fff3':'#a5b7c6'}" stroke-width=".12"/>`).join('');
}
export function editor(sim){
  let fins,index=0,undo=[],redo=[],drag,frame,job,timer,active=false,liveArray=false;
  let mine,other,shown='preview',cut=false,side='mine',conditions,choice,stats;
  const stage=$('scene'),root=$('studio');
  const snapshot=()=>({fins,index});
  const remember=s=>{undo.push(s);if(undo.length>60)undo.shift();redo=[]};
  const pref=()=>Object.fromEntries(Object.entries(controls).map(([k,id])=>[k,$(id).valueAsNumber]));
  function setConditions(c){
    for(const [k,id] of Object.entries(controls))$(id).value=c[k];
    conditions=pref();ranges();
  }
  function tab(compare){
    $('edInverse').hidden=!compare;$('edParams').hidden=compare;
    $('editTab').classList.toggle('sel',!compare);$('inverseTab').classList.toggle('sel',compare);
    if(compare)$('edInverse').prepend($('edGoals'));
    else document.querySelector('.edConditions').append($('edGoals'));
    document.querySelector('.edScroll').scrollTop=0;
  }
  $('editTab').onclick=()=>tab(false);
  $('inverseTab').onclick=()=>tab(true);
  function preview(){
    cancelAnimationFrame(frame);
    frame=requestAnimationFrame(()=>{if(active&&shown==='preview')sim.preview(fins,index,stats,conditions.speed)});
  }
  function refreshView(){
    const result=side==='mine'?mine:other;
    if(!result||shown==='preview'){shown='preview';side='mine'}
    for(const b of all('[data-display]')){
      b.classList.toggle('sel',b.dataset.display===shown);
      b.disabled=b.dataset.display!=='preview'&&!mine;
    }
    const editing=shown==='preview';
    $('edSection').hidden=$('edLegend').hidden=editing;
    $('edCutBar').hidden=editing||!cut;
    $('edSection').classList.toggle('sel',cut);
    if(editing){
      $('edSource').textContent='实时几何 · 流道示意';
      $('edTips').textContent='按通流截面估算平均速度，复算后可查看数值场';
      preview();return;
    }
    const {info}=result;
    $('edSource').textContent=(side==='mine'?'我的设计':label(info))+' · '+(info.backend==='gpu'?'WebGPU':'CPU')+' 复算';
    $('edTips').textContent=info.speed+' m/s · '+info.steps.toLocaleString('en-US')+' 步 · 流量偏差 '+fmt(info.massErr*100,2)+'%';
    const scale=bounds(info,shown).map(t=>fmt(shown==='heat'?conditions.ambient+t*conditions.power/100:shown==='ti'?100*t:t));
    $('edLegend').innerHTML=scale[0]+'<i style="background:linear-gradient(90deg,'+fields[shown].colors.join(',')+')"></i>'+scale[1]+' '+fields[shown].unit;
    $('edY').textContent=$('edCut').value+' mm';
    sim.inspect(result,shown,cut?+$('edCut').value:null);
  }
  function renderInputs(){
    for(const k of keys)piece(k).value=fins[index][k];
    $('edPiece').textContent='鳍片 '+(index+1)+' / '+fins.length+' · mm';
    $('edRemove').disabled=fins.length<=1;
    $('edSplit').disabled=fins[index].l<2||fins.length>=96;
    $('edAdd').disabled=fins.length>=96;
    $('edUndo').disabled=!undo.length;$('edRedo').disabled=!redo.length;
    $('edArrayHint').textContent=liveArray?'移动滑块即可调整整排直板。':'生成整排将替换当前几何，可撤销。';
    $('edArray').textContent=liveArray?'恢复默认':'生成整排';
    for(const id of arrayIds)$(id).disabled=!liveArray;
    map(fins,index);
  }
  function metrics(){
    const pairs=[['最窄处通流率',fmt(stats.free*100)+'%'],['暴露面积',fmt(stats.area/100)+' cm²'],
      ['鳍片铝体积',fmt(stats.volume/1000)+' cm³'],['平均面热负荷',fmt(conditions.power*100/stats.area,3)+' W/cm²']];
    $('edStats').innerHTML=pairs.map(([k,v])=>'<div><small>'+k+'</small><strong>'+v+'</strong></div>').join('');
  }
  function geometry(next,idx,record=true,array=false){
    try{next=checkDesign(next)}catch(e){notify(e.message);return false}
    if(record&&fins)remember(snapshot());
    fins=next;index=clamp(idx,0,fins.length-1);liveArray=array;
    stats=designData(fins);mine=null;shown='preview';cut=false;
    notify();renderInputs();metrics();invalidate();refreshView();return true;
  }
  function select(idx){
    index=(idx+fins.length)%fins.length;
    shown='preview';notify();renderInputs();refreshView();reading();
  }
  function restore(from,to){
    if(!from.length)return;
    to.push(snapshot());const s=from.pop();geometry(s.fins,s.index,false);
  }
  $('edUndo').onclick=()=>restore(undo,redo);
  $('edRedo').onclick=()=>restore(redo,undo);
  $('edNext').onclick=()=>select(index+1);
  $('edPrev').onclick=()=>select(index-1);
  function preset(id){
    const plate=id.startsWith('plate');
    if(plate){
      [48/(+id.slice(-1)),1,24,64].forEach((v,i)=>$(arrayIds[i]).value=v);ranges();
    }
    geometry(template(id),0,true,plate);
  }
  for(const id of CASES){
    const b=document.createElement('button');b.dataset.template=id;
    b.textContent=label({mode:id.slice(0,-1),pitch:+id.slice(-1)});
    b.onclick=()=>preset(id);$('edPresets').append(b);
  }
  function array(record=true){
    const [n,w,h,l]=values(arrayIds);
    try{geometry(plates(n,w,h,l),Math.min(index,n-1),record,true)}
    catch(e){notify('阵列放不下，请减小厚度或片数。')}
  }
  $('edArray').onclick=()=>liveArray?preset('plate4'):array();
  for(const id of arrayIds){
    const input=$(id);
    input.oninput=()=>{
      const thick=$('edThick'),count=$('edCount');
      if(+count.value*(+thick.value+.5)>48){
        if(id==='edCount')thick.value=Math.floor(96/count.value)/2-.5;
        else count.value=Math.floor(48/(+thick.value+.5));
      }
      ranges();array(!input.dataset.dragging);input.dataset.dragging='1';
    };
    input.onchange=()=>delete input.dataset.dragging;
  }
  for(const k of keys){
    const e=piece(k);
    e.onchange=()=>{
      const next=fins.slice();next[index]={...fins[index],[k]:e.valueAsNumber};
      if(!geometry(next,index))e.value=fins[index][k];
    };
    e.onkeydown=event=>{if(event.key==='Enter')e.blur()};
  }
  $('edRemove').onclick=()=>geometry(fins.filter((_,i)=>i!==index),index);
  $('edSplit').onclick=()=>{
    const next=fins.slice(),f=next[index],l=Math.floor(f.l-1)/2;
    next.splice(index,1,{...f,l},{...f,x:f.x+l+1,l:f.l-l-1});geometry(next,index+1);
  };
  $('edAdd').onclick=()=>{
    const f=fins[index];
    for(const [l,w] of [[f.l,f.w],[Math.min(f.l,12),1],[4,.5]]){
      for(let z=0;z+w<=48;z+=.5)for(let x=0;x+l<=64;x+=.5){
        const candidate={x,z,l,w,h:f.h};
        if(fins.every(p=>separate(p,candidate))){geometry([...fins,candidate],fins.length);return}
      }
    }
    notify('没有足够空位，请先移开或删除一片。');
  };
  const plan=$('edMap');
  function position(e){
    const p=new DOMPoint(e.clientX,e.clientY).matrixTransform(plan.getScreenCTM().inverse());
    return {x:p.x,z:p.y};
  }
  plan.onpointerdown=e=>{
    if(drag||e.button!==0)return;
    const p=position(e);
    let i=Number(e.target.dataset.piece);
    if(!Number.isInteger(i)){
      let best=1.4;
      fins.forEach((f,j)=>{
        const d=Math.hypot(p.x-clamp(p.x,f.x,f.x+f.l),p.z-clamp(p.z,f.z,f.z+f.w));
        if(d<best){best=d;i=j}
      });
    }
    if(!Number.isInteger(i))return;
    e.preventDefault();plan.setPointerCapture(e.pointerId);
    select(i);drag={p,f:fins[i],id:e.pointerId,moved:false};
  };
  plan.onpointermove=e=>{
    if(!drag||drag.id!==e.pointerId)return;
    const p=position(e),{f}=drag;
    const x=clamp(snap(f.x+p.x-drag.p.x),0,64-f.l),z=clamp(snap(f.z+p.z-drag.p.z),0,48-f.w);
    if(x===fins[index].x&&z===fins[index].z)return;
    const next=fins.slice();next[index]={...f,x,z};
    if(geometry(next,index,!drag.moved))drag.moved=true;
  };
  plan.onlostpointercapture=()=>drag=null;

  function compare(){
    choice=inverse(conditions);
    const {best,rows,status}=choice;
    const title={met:'双目标达标 · 最低压降',hot:'温度超限 · 限压内最低温',over:'全部超压 · 最低压降'}[status];
    $('edPick').innerHTML=`<small>${title}</small><strong>${label(best)}</strong>
      <span>模型预测　${fmt(best.peak)} °C　${fmt(best.dp,2)} Pa</span>`;
    $('edPick').classList.toggle('miss',status!=='met');
    $('edTable').innerHTML='<div><span>样板 · 净距</span><span>最高铝温</span><span>压降</span></div>'+
      rows.map(r=>`<div><span>${label(r)}</span><span class="${r.peak>conditions.target?'warn':''}">${fmt(r.peak)} °C</span><span class="${!r.feasible?'warn':''}">${fmt(r.dp,2)} Pa</span></div>`).join('');
    if(other&&(key(other.info)!==key(best)||other.info.speed!==conditions.speed))other=null;
    if(!other&&side==='other')side='mine';
    reading();
  }
  function reading(){
    const box=$('edReading');
    if(!mine){
      box.textContent='复算获得最高铝温和压降。「复算两案」会同时检验模型推荐。';
      return;
    }
    const measured=thermal(mine.info,conditions);
    const entry=(name,id,r)=>{
      const ok=r.peak<=conditions.target&&r.dp<=conditions.limit;
      return `<button class="measure ${side===id&&shown!=='preview'?'chosen':''}" data-result="${id}">${name}
        <b class="${ok?'':'warn'}">${fmt(r.peak)} °C　${fmt(r.dp,2)} Pa</b> ${ok?'达标':'超限'} ›</button>`;
    };
    let html=entry('我的设计','mine',measured);
    if(other){
      const ref=thermal(other.info,conditions);
      const eligible=r=>r.peak<=conditions.target&&r.dp<=conditions.limit;
      const verdict=eligible(measured)&&eligible(ref)?
        (Math.abs(measured.dp-ref.dp)<.01?'两案压降相近':measured.dp<ref.dp?'两案达标，我的压降更低':'两案达标，样板压降更低'):
        eligible(measured)?'仅我的设计达标':eligible(ref)?'仅推荐样板达标':'两案均超限';
      const delta=(v,n=2)=>(v>0?'+':'')+fmt(v,n);
      html+=entry(label(other.info),'other',ref)+
        '<small>我的设计 − 样板复算　'+delta(measured.peak-ref.peak)+' °C　'+delta(measured.dp-ref.dp)+' Pa</small><div class="edVerdict">'+verdict+'</div>';
    }else html+='<small>当前为风洞复算值，可继续复算推荐样板。</small>';
    box.innerHTML=html;
    for(const b of box.querySelectorAll('button'))b.onclick=()=>{
      side=b.dataset.result;if(shown==='preview')shown='heat';
      refreshView();reading();
    };
  }
  $('edLoadBest').onclick=()=>{preset(key(choice.best));tab(false)};
  const runButtons=()=>{
    $('edStop').hidden=$('edProgress').hidden=!job;
    $('edSolve').hidden=$('edPair').hidden=!!job;
    $('edBackend').disabled=!!job;
  };
  function cancel(){
    clearTimeout(timer);
    if(job){job.worker.terminate();job=null}
    runButtons();
  }
  function invalidate(){
    cancel();compare();
    if($('edAuto').checked&&!mine)timer=setTimeout(()=>solve(false),1000);
  }
  for(const [k,id] of Object.entries(controls)){
    const e=$(id);
    e.oninput=()=>{
      if(!e.validity.valid)return;
      const prior=conditions.speed;
      conditions={...conditions,[k]:e.valueAsNumber};
      ranges();metrics();
      if(conditions.speed!==prior){
        mine=other=null;invalidate();
      }else{
        const last=key(choice.best);
        compare();
        if(last!==key(choice.best)&&job?.reference)cancel();
      }
      refreshView();
    };
    e.onchange=()=>{if(!e.validity.valid)e.value=conditions[k]};
  }
  $('edBackend').onchange=()=>{mine=other=null;invalidate();refreshView()};
  $('edAuto').onchange=()=>{
    clearTimeout(timer);
    if($('edAuto').checked&&!job&&!mine)timer=setTimeout(()=>solve(false),1000);
  };
  $('edStop').onclick=()=>{cancel();$('edAuto').checked=false;notify('已取消，保留当前设计。')};
  $('edSolve').onclick=()=>solve(false);
  $('edPair').onclick=()=>{tab(true);solve(true)};
  function solve(pair){
    cancel();notify();
    if(!active)return;
    if(mine&&(!pair||other)){
      shown='heat';side='mine';refreshView();reading();return;
    }
    const reference=!!mine;
    const {mode,pitch}=choice.best;
    const input={...(reference?{mode,pitch}:{mode:'custom',fins}),speed:conditions.speed,res:2,backend:$('edBackend').value};
    const title=reference?'推荐样板':'我的设计';
    const fail=msg=>{cancel();$('edReading').textContent=title+'计算失败 · '+msg};
    try{
      const worker=new Worker(new URL('solver-worker.js',document.baseURI),{type:'module'});
      job={worker,reference};runButtons();
      $('edActivity').textContent=title+' · 准备计算';
      $('edBar').removeAttribute('value');
      worker.onmessage=({data})=>{
        if(worker!==job?.worker)return;
        if(data.type==='error'){fail(data.message);return}
        if(data.type==='progress'){
          const heat=data.stage==='heat';
          if(heat)$('edBar').removeAttribute('value');
          else {$('edBar').max=data.steps;$('edBar').value=data.step}
          $('edActivity').textContent=title+' · '+(heat?'传热迭代 '+data.step:'流动 '+data.step+' / '+data.steps);
          return;
        }
        if(data.type!=='result')return;
        cancel();
        if(reference)other=new Field(data.meta,data.data);
        else mine=new Field(data.meta,data.data);
        side='mine';shown='heat';cut=false;refreshView();reading();
        if(!reference&&pair&&!other)solve(true);
      };
      worker.onerror=e=>{if(job?.worker===worker)fail(e.message||'无法启动求解器')};
      worker.postMessage(input);
    }catch(e){fail(e.message)}
  }
  for(const b of all('[data-display]'))b.onclick=()=>{
    shown=b.dataset.display;refreshView();reading();
  };
  $('edSection').onclick=()=>{
    cut=!cut;refreshView();sim.view(cut?'top':'design');
  };
  $('edCut').oninput=refreshView;
  $('edView').onclick=()=>sim.view('design');
  $('edTop').onclick=()=>sim.view('top');
  $('edFront').onclick=()=>sim.view('end');
  $('edSave').onclick=()=>{
    const payload={version:'finlab-design/v1',unit:'mm',fins,conditions,
      prediction:choice.best,computed:{custom:mine?.info,reference:other?.info}};
    const a=document.createElement('a');
    a.href=URL.createObjectURL(new Blob([JSON.stringify(payload,null,2)+'\n'],{type:'application/json'}));
    a.download='FinLab-design.json';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000);
  };
  $('edImport').onclick=()=>$('edFile').click();
  $('edFile').onchange=async e=>{
    const file=e.target.files[0];if(!file)return;e.target.value='';
    try{
      if(file.size>250000)throw Error('设计文件过大');
      const data=JSON.parse(await file.text());
      if(!active)return;
      if(data.version!=='finlab-design/v1'||data.unit!=='mm')throw Error('请选择 FinLab 设计 JSON');
      const next=checkDesign(data.fins);
      for(const [k,id] of Object.entries(controls)){
        const input=$(id),v=data.conditions?.[k];
        if(!Number.isFinite(v)||v<+input.min||v>+input.max||
          (input.step!=='any'&&!Number.isInteger(v*(k==='speed'?10:1))))throw Error('工况超出范围');
      }
      other=null;setConditions(data.conditions);geometry(next,0);tab(false);
    }catch(e){notify(e instanceof SyntaxError?'JSON 文件无法读取':e.message)}
  };
  function close(){
    if(!active)return;
    active=false;drag=null;cancel();cancelAnimationFrame(frame);
    $('edAuto').checked=false;root.hidden=true;
    document.body.classList.remove('designing');$('stage').prepend(stage);
    sim.leaveDesign();$('design').focus({preventScroll:true});
  }
  $('backToLab').onclick=close;
  document.addEventListener('keydown',e=>{
    if(!active)return;
    if(e.key==='Escape'){e.preventDefault();close()}
    if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='z'&&e.target.tagName!=='INPUT'){
      e.preventDefault();$(e.shiftKey?'edRedo':'edUndo').click();
    }
  });
  return (state,limit)=>{
    root.hidden=false;document.body.classList.add('designing');$('edStage').prepend(stage);
    active=true;root.scrollTop=0;
    $('edBackend').querySelector('[value=gpu]').disabled=!navigator.gpu;
    if(!navigator.gpu)$('edBackend').value='cpu';
    sim.enterDesign(select);
    if(!fins){
      setConditions({speed:state.speed,power:state.power,ambient:state.ambient,limit:clamp(limit,0,500),target:85});
      preset(state.layout);
    }else {refreshView();reading()}
    requestAnimationFrame(()=>{if(active)sim.view('design',true)});
  };
}
