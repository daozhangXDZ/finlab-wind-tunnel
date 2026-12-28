import {CASES} from './field.js';
const $=id=>document.getElementById(id);
export const engine=c=>c.backend==='cpu'?'Wasm · CPU':c.backend==='gpu'?'Wasm · WebGPU':'Metal';
export const localFields=new Map();

// The reference manifest is immutable. Keep at most one speed sweep (7 fields)
// in tab memory and release the entire Worker heap on completion or cancellation.
export function computePanel({dialog,close,label,onResult,toast}){
  let job,ready;
  const title='浏览器求解';
  const badge=text=>{$('runLabel').textContent=text};
  const describe=c=>label(c)+' · '+c.speed+' m/s';
  function open(c,showReady=false){
    if(job){showProgress();return}
    if(ready&&showReady){const r=ready;ready=null;badge(title);onResult(r);return}
    const options=CASES.map(key=>{
      const t={mode:key.slice(0,-1),pitch:+key.slice(-1)};
      return '<option value="'+key+'" '+(key===c.mode+c.pitch?'selected':'')+'>'+label(t)+'</option>';
    }).join('');
    dialog(title,`
      <div class="simTag">RUST / WASM <span id="gridSize"></span><span id="steps"></span></div>
      <form id="simForm">
        <div class="simInputs">
          <label>散热片布局<select id="layoutPick">${options}</select></label>
          <label>来流速度 · m/s<input id="customSpeed" type="number" min="1" max="3" step="0.1" value="${c.speed}" required></label>
        </div>
        <div class="simInputs">
        <label>网格尺寸<select id="mesh">
          <option value="2">标准 · 0.5 mm</option>
          <option value="4" ${c.res===4?'selected':''}>加密 · 0.25 mm</option>
        </select></label>
        <label>计算设备<select id="computeDevice">
          <option value="gpu" ${navigator.gpu?'':'disabled'}>WebGPU 加速</option>
          <option value="cpu" ${navigator.gpu?'':'selected'}>CPU · 单线程</option>
        </select></label>
        </div>
        <p id="simNote"></p>
        <p>风速可在 1–3 m/s 之间以 0.1 m/s 调节。热场按 100 W 计算，显示时换算到面板功率和进风温度。</p>
        <p>结果只保留在本标签页内，最多 7 组，按相同风速和网格单独比较。刷新前可导出场文件。</p>
        <button class="primary" id="beginSolve">开始计算</button>
      </form>
      <div id="savedFields"></div>`);
    const note=()=>{
      const cpu=$('computeDevice').value==='cpu';
      if(cpu)$('mesh').value='2';
      $('mesh').options[1].disabled=cpu;
      const fine=$('mesh').value==='4';
      $('gridSize').textContent=fine?'12,386,304 格点':'1,548,288 格点';
      $('steps').textContent=fine?'28,800 步':'14,400 步';
      $('simNote').className=cpu||fine?'notice':'simNote';
      $('simNote').textContent=cpu?'CPU 全场计算可能需要数十分钟以上。可关闭面板继续浏览，或随时取消。':
        fine?'加密计算需要数 GB 可用内存、支持大缓冲区的 GPU，可能运行十几分钟或更久。请先导出重要结果。':
        'WebGPU 推进流场，Rust 求解传热。请为计算预留数百 MB 内存。';
    };
    note();$('computeDevice').onchange=$('mesh').onchange=note;
    $('simForm').onsubmit=e=>{
      e.preventDefault();
      const key=$('layoutPick').value;
      start({mode:key.slice(0,-1),pitch:+key.slice(-1),speed:+$('customSpeed').value,backend:$('computeDevice').value,res:+$('mesh').value});
    };
    if(localFields.size){
      $('savedFields').innerHTML='<p>本页计算记录</p>';
      for(const {meta} of [...localFields.values()].reverse()){
        const b=document.createElement('button');
        b.textContent=describe(meta)+' · '+1/meta.res+' mm · '+meta.dp.toFixed(2)+' Pa';
        b.onclick=()=>{close();onResult(meta)};
        $('savedFields').append(b);
      }
    }
  }
  function showProgress(){
    dialog(title,'<div class="simTag">'+engine(job.input)+'<span>'+1/job.input.res+' mm</span></div><p><strong>'+describe(job.input)+'</strong></p>'+
      '<progress id="solveProgress" max="'+7200*job.input.res+'"></progress><p id="solveStatus" role="status"></p>'+
      '<p>计算在独立线程中进行。可以收起此窗口，刷新或关闭标签页会停止计算。</p>'+
      '<div class="simButtons"><button class="primary" id="minimize">后台计算</button><button id="cancelSolve">取消计算</button></div>');
    $('minimize').onclick=close;
    $('cancelSolve').onclick=()=>{stop();close();toast('计算已取消，原流场保持不变')};
    progress(job.progress);
  }
  function progress(p){
    job.progress=p;
    let tag='准备中',s='初始化计算设备与三维网格…';
    if(p?.stage==='flow'){
      tag=Math.floor(100*p.step/p.steps)+'%';
      s='流场 · '+p.step.toLocaleString('en-US')+' / '+p.steps.toLocaleString('en-US')+' 步　截面均速 '+p.velocity.toFixed(3)+' m/s';
    }else if(p?.stage==='heat'){
      tag='传热中';
      s=p.step?'传热 · 第 '+p.step+' 轮　100 W 温升 '+p.rise.toFixed(2)+' K':'传热 · 投影通量并构建铝材导热矩阵…';
    }
    badge('求解 · '+tag);
    if($('solveProgress')){
      if(p?.stage==='flow')$('solveProgress').value=p.step;
      else $('solveProgress').removeAttribute('value');
      $('solveStatus').textContent=s;
    }
  }
  function stop(){
    job.worker.terminate();job=null;badge(title);
  }
  function fail(message){
    stop();
    dialog('计算未完成','<p class="notice" id="solverError"></p><p>已保留原流场。若设备不支持 WebGPU，可选择 CPU 和标准网格再试。</p>');
    $('solverError').textContent=message;
  }
  function start(input){
    try{
      const worker=new Worker(new URL('solver-worker.js',document.baseURI),{type:'module'});
      ready=null;job={worker,input};
      showProgress();
      worker.onmessage=({data})=>{
        if(job?.worker!==worker)return;
        if(data.type==='progress'){progress(data);return}
        if(data.type==='error'){fail(data.message);return}
        if(data.type!=='result')return;
        stop();
        const c=data.meta;
        localFields.delete(c.id);localFields.set(c.id,{meta:c,blob:new Blob([data.data])});
        if(localFields.size>7)localFields.delete(localFields.keys().next().value);
        if(document.querySelector('dialog[open] #solveProgress')){
          close();onResult(c);
        }else{
          ready=c;badge('查看结果');toast(describe(c)+' 已完成，点击顶部查看结果');
        }
      };
      worker.onerror=e=>{if(job?.worker===worker)fail(e.message||'无法启动求解线程')};
      worker.postMessage(input);
    }catch(e){
      if(job)fail(e.message);else toast('无法启动求解线程，请通过本地服务或 HTTPS 打开')
    }
  }
  open.busy=()=>!!job;
  return open;
}
