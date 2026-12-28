import {rank} from './surrogate.js';
import validation from '../models/validation.json' with {type:'json'};

const $=id=>document.getElementById(id);
export function selectSink({dialog,layoutName,openCompute,state,limit}){
  const {speed,ambient,power}=state;
  dialog('散热片快速选型',`
    <div id="screening">
      <div class="simTag">FINS / 01 <span>预测 · 0.5 mm</span><span>${power} W · ${ambient} °C</span></div>
      <div class="screenInputs">
        <label><span><span id="speedTerm">来流风速</span> <b id="speedVal"></b></span>
          <input type="range" min="1" max="3" value="${speed}" step="0.1" id="pickSpeed"></label>
        <label>压降上限 · Pa<input type="number" min="0" max="500" step="any" id="pickLimit" required value="${limit}"></label>
      </div>
      <label class="adjust"><input type="checkbox" id="adjustSpeed">允许降低风速以满足压降上限</label>
      <div id="suggest" aria-live="polite"></div>
      <div id="risk" role="status"></div>
      <div class="pickRow pickHead"><span>布局 · 净距</span><span>m/s</span><span>最高铝温</span><span>压降</span><span></span></div>
      <div id="choices"></div>
      <div class="pickNote">点击任一行进入风洞复算。橙色 ↑ 表示超压，≈ 表示接近上限。<br>
        仅预测 7 种布局的热阻和压降。14 组留出复算中，${validation.power} W 热点平均绝对误差 ${validation.fit.maeC.toFixed(2)} °C，压降平均绝对百分比误差 ${validation.fit.mapePaPercent.toFixed(2)}%。加密网格可能改变排名。</div>
      <div class="modelLinks"><a href="./fins.json" download>公式系数</a><a href="./fins.onnx" download>下载 ONNX</a></div>
    </div>`);
  const slider=$('pickSpeed'),budget=$('pickLimit'),adjust=$('adjustSpeed');
  function refresh(){
    const speed=slider.valueAsNumber,limit=budget.valueAsNumber;
    $('speedTerm').textContent=adjust.checked?'风速上限':'来流风速';
    $('speedVal').textContent=speed.toFixed(1)+' m/s';
    slider.style.setProperty('--pct',(speed-1)*50+'%');
    const box=$('suggest'),choices=$('choices');
    if(!budget.validity.valid){
      box.textContent='请输入 0 至 500 Pa 的压降上限';
      $('risk').textContent='';
      choices.replaceChildren();
      return;
    }
    const {rows,winner}=rank({speed,limit,power,ambient,adjust:adjust.checked});
    // A descriptive reminder, never a confidence bound or feasibility guarantee.
    const near=r=>Math.abs(r.dp-limit)<=limit*validation.fit.maxPaPercent/100;
    box.innerHTML=winner?
      `<div><small>预测最低温 · ${winner.speed.toFixed(1)} m/s</small><strong>${layoutName(winner)}</strong></div>
       <div><b>${winner.peak.toFixed(1)} °C</b><small>${winner.dp.toFixed(2)} Pa</small></div>
       <button class="primary" id="verifyPick">风洞复算</button>`:
      `没有满足条件的方案，最低预测压降为 ${rows[0].dp.toFixed(2)} Pa。`;
    $('risk').textContent=winner&&near(winner)?
      '推荐方案接近压降上限，复算后可能超压。请一并检查压降更低的候选。':'';
    if(winner)$('verifyPick').onclick=()=>openCompute(winner);
    choices.replaceChildren(...rows.map(r=>{
      const button=document.createElement('button');
      button.className='pickRow'+(r===winner?' bestPick':'')+(r.feasible?'':' overPick');
      button.title='复算'+layoutName(r)+'，预测热阻 '+r.resistance.toFixed(4)+' K/W';
      button.innerHTML=`<span>${layoutName(r)}</span><span>${r.speed.toFixed(1)}</span>
        <span>${r.peak.toFixed(1)} °C</span><span>${near(r)?'≈ ':''}${r.dp.toFixed(2)} Pa${r.feasible?'':' ↑'}</span><span>›</span>`;
      button.onclick=()=>openCompute(r);
      return button;
    }));
  }
  $('screening').oninput=refresh;
  refresh();
}
