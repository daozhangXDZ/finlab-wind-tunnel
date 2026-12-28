const iconButton=(id,icon,text)=>`<button id="${id}" title="${text}" aria-label="${text}"><i data-i="${icon}"></i><span>${text}</span></button>`;
const slider=(id,name,min,max,step,value,unit)=>`
  <label class="edRange"><span>${name}</span><output id="${id}Out"></output>
  <input id="${id}" data-unit="${unit}" type="range" min="${min}" max="${max}" step="${step}" value="${value}"></label>`;
const number=(id,name,min,max,step=0.5)=>`<label class="edNumber">${name}
<input type="number" required id="${id}" min="${min}" max="${max}" step="${step}"></label>`;
export const editorView=`
<div class="edHead row">
  ${iconButton('backToLab','back','返回风洞')}
  <h2>鳍片设计台</h2>
  <span class="grow"></span>
  ${iconButton('edUndo','undo','撤销')}${iconButton('edRedo','redo','重做')}
  ${iconButton('edImport','open','导入')}${iconButton('edSave','download','保存设计')}
  <input type="file" accept=".json,application/json" id="edFile" hidden>
</div>
<div class="edBody">
 <div class="edWork">
  <div id="edStage">
    <div class="edView row">
      <button data-display="preview" class="sel">编辑</button>
      <button data-display="speed" disabled>风速</button>
      <button data-display="heat" disabled>温度</button>
      <button data-display="ti" disabled>湍流</button>
      <button data-display="pressure" disabled>静压</button>
    </div>
    <div class="edCam row">
      <button id="edView" title="恢复视角" aria-label="恢复视角"><i data-i="reset"></i></button>
      <button id="edTop">俯视</button>
      <button id="edFront">端视</button>
      <button id="edSection" hidden>剖面</button>
    </div>
    <div id="edLegend" hidden></div>
    <div id="edCutBar" hidden><label>高度<input type="range" id="edCut" min=".25" max="27.75" step=".5" value="12.25"><output id="edY"></output></label></div>
    <div class="edStatus"><b id="edSource"></b><span id="edTips"></span></div>
  </div>
  <div class="edStats" id="edStats"></div>
  <div class="edTools">
    <div class="edPlan">
      <div class="row"><strong>俯视编辑</strong><span class="grow"></span><small>来流 →</small></div>
      <svg id="edMap" viewBox="0 0 64 48" aria-label="拖动鳍片改变位置"></svg>
    </div>
    <div class="edSingle">
      <div class="row">
        <h2 id="edPiece"></h2><span class="grow"></span>
        <button id="edPrev" aria-label="上一片">‹</button><button id="edNext" aria-label="下一片">›</button>
      </div>
      <div class="edFields">
        ${number('pieceX','起点 X',0,63.5)}${number('pieceZ','横向 Z',0,47.5)}
        ${number('pieceL','长度',.5,64)}${number('pieceW','厚度',.5,48)}${number('pieceH','高度',1,26)}
      </div>
      <div class="row edActions"><button id="edAdd">＋ 增片</button><button id="edSplit">切分</button><button id="edRemove">删除</button></div>
      <p id="edFeedback" role="status"></p>
    </div>
  </div>
 </div>
 <div class="edSide">
  <div class="edTabs row"><button class="sel" id="editTab">参数设计</button><button id="inverseTab">模型反向对比</button></div>
  <div class="edScroll">
    <div id="edParams">
      <div class="row"><h2>从样板开始</h2><span class="grow"></span><small>按净距选择</small></div>
      <div id="edPresets"></div>
      <div class="row"><h2>平行直板阵列</h2><span class="grow"></span><button id="edArray">生成整排</button></div>
      <p id="edArrayHint">整排生成会替换当前几何，可撤销。</p>
      ${slider('edCount','片数',2,24,1,12,'片')}
      ${slider('edThick','厚度',.5,3,.5,1,'mm')}
      ${slider('edHeight','高度',4,26,.5,24,'mm')}
      ${slider('edLength','长度',8,64,.5,64,'mm')}
    </div>
    <div id="edInverse" hidden>
      <div id="edPick"></div>
      <div id="edTable"></div>
      <p>同风速下先满足温度和压降，再选压降最低的样板。模型只预测 7 种样板，手绘方案由风洞计算。</p>
      <button id="edLoadBest">载入推荐几何</button>
    </div>
    <div class="edConditions">
      <h2>工况与设计目标</h2>
      ${slider('edSpeed','来流风速',1,3,.1,2,'m/s')}
      ${slider('edPower','热源功率',20,120,1,65,'W')}
      ${slider('edAir','进风温度',15,40,1,25,'°C')}
      <div class="row" id="edGoals">${number('edLimit','压降上限 · Pa',0,500,'any')}${number('edTarget','温度上限 · °C',15,500,'any')}</div>
    </div>
  </div>
  <div class="edFoot">
    <div id="edReading" aria-live="polite"></div>
    <div id="edProgress" hidden><progress id="edBar"></progress><div id="edActivity"></div></div>
    <div class="row edDevice"><label><input id="edAuto" type="checkbox">修改后自动复算</label><span class="grow"></span><select id="edBackend" aria-label="计算设备"><option value="gpu">WebGPU</option><option value="cpu">CPU</option></select><small>0.5 mm</small></div>
    <div class="row edRun"><button id="edSolve" class="primary">复算我的设计</button><button id="edPair">复算两案</button><button id="edStop" hidden>取消计算</button></div>
  </div>
 </div>
</div>`;
