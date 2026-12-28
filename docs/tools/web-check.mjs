// Standalone supplement, leaving the original Metal experiment and paper unchanged.
import fs from 'node:fs';
import assert from 'node:assert/strict';
import {CASES} from '../../src/field.js';
const read=f=>JSON.parse(fs.readFileSync(f));
const batch=read('results/web-all.json');
const fine=read('results/web-fine.json');
const rows=[...batch.cases,...fine.cases];
const ref=c=>read('public/data/'+c.id+'.json');
const fmt=(x,d=3)=>Number(x).toFixed(d);
const peak=c=>25+.65*c.rise;
assert.equal(batch.cases.length,21);
assert.equal(fine.cases.length,1);
assert.equal(fine.cases[0].id,'plate4-2x');
const csv=['case,grid_mm,inlet_m_s,web_dp_Pa,metal_dp_Pa,delta_dp_percent,web_peak_C,metal_peak_C,delta_peak_K,web_mass_error_percent,web_energy_error_percent,web_drift_percent,web_cg_residual,web_vmax_m_s,metal_vmax_m_s,web_ti_mean,metal_ti_mean,web_ti_max,metal_ti_max'];
for(const c of rows){
  const m=ref(c);
  assert(c.backend==='gpu'&&c.res===m.res&&c.samples===m.samples&&c.steps===m.steps);
  assert(Math.abs(c.peakDelta65-(peak(c)-peak(m)))<1e-8);
  assert(Math.abs(c.pressurePct-100*(c.dp/m.dp-1))<1e-8);
  assert(c.massErr<.04&&Math.abs(c.energyErr)<.025&&c.cgResidual<1e-4);
  csv.push([c.id,1/c.res,c.speed,c.dp,m.dp,c.pressurePct,peak(c),peak(m),c.peakDelta65,100*c.massErr,
    100*c.energyErr,100*c.drift,c.cgResidual,c.vmax,m.vmax,c.tiMean,m.tiMean,c.tiMax,m.tiMax].map(v=>typeof v==='number'?Number(v.toPrecision(9)):v).join(','));
}
fs.writeFileSync('docs/data/web-check.csv',csv.join('\n')+'\n');
const worst=k=>batch.cases.reduce((a,b)=>Math.abs(a[k])>Math.abs(b[k])?a:b);
const max=k=>Math.abs(worst(k)[k]);
const maxDelta=k=>Math.max(...batch.cases.map(c=>Math.abs(c[k]-ref(c)[k])));
const chart=[`<svg xmlns="http://www.w3.org/2000/svg" width="1080" height="560" viewBox="0 0 1080 560" role="img" aria-labelledby="title">
<title id="title">同网格复算，浏览器与 Metal 的压降和最高铝温绝对差异</title>
<rect width="1080" height="560" fill="#0c1826" rx="18"/>
<g font-family="system-ui,'PingFang SC',sans-serif" fill="#edf6fa" font-size="17">
<text x="36" y="48" font-size="25" font-weight="650">同一网格的两次独立求解</text>
<text x="1040" y="48" text-anchor="end" fill="#8eaac5">0.5 mm　·　65 W　·　25 °C</text>
<path d="M36 69H1044" stroke="#284056"/>
<text x="36" y="113" fill="#acc2d4">布局 / 净距</text>
<text x="398" y="111" font-size="18" fill="#64ead6" text-anchor="middle">压降相对差的绝对值　%</text>
<text x="837" y="111" font-size="18" fill="#ffc488" text-anchor="middle">最高铝温绝对差　°C</text>`];
for(const [col,key] of ['pressurePct','peakDelta65'].entries()){
  for(let speed=1;speed<=3;speed++){
    const x=191+col*438+(speed-1)*140;
    chart.push(`<text x="${x+66}" y="152" text-anchor="middle" fill="#9db7d0">${speed} m/s</text>`);
    for(const [i,k] of CASES.entries()){
      const c=batch.cases.find(r=>r.id===k+'-'+speed);
      const label=({plate:'直板',offset:'错列',pin:'方针'})[c.mode]+'　'+(c.pitch-(c.mode==='pin'?3:1))+' mm';
      const y=169+46*i;
      if(!col&&speed===1)chart.push(`<text x="36" y="${y+26}">${label}</text>`);
      const v=Math.abs(c[key]),a=v/Math.max(max(key),1e-10);
      const txt=v<.0005?'&lt;0.001':fmt(v);
      chart.push(`<rect x="${x}" y="${y}" width="132" height="39" rx="5" fill="${col?'#ad652d':'#008c83'}" fill-opacity="${fmt(.09+.76*a)}"/>
        <text x="${x+66}" y="${y+26}" text-anchor="middle" font-family="ui-monospace,monospace">${txt}</text>`);
    }
  }
}
chart.push(`<text x="36" y="527" fill="#a0b6ca" font-size="16">各指标分开着色，颜色越亮表示两次计算差异越大。参考值取自相同风速的 Metal 场。</text></g></svg>`);
fs.writeFileSync('docs/figures/web-check.svg',chart.join('\n'));
const f=fine.cases[0];
const summary=`<!-- check:start -->
### 后端一致性附图

![21 个标准网格工况的逐布局压降与最高铝温差异](figures/web-check.svg)

在本机 Chrome ${batch.browser} 的 21 个标准算例中，最大压降相对差为 **${fmt(max('pressurePct'))}%**（${worst('pressurePct').id}），最大铝温绝对差为 **${fmt(max('peakDelta65'))} °C**（${worst('peakDelta65').id}）。压降以相同网格的 Metal 值为分母。温度按 65 W 和 25 °C 换算。

检查风速与湍流强度时，先分别取每个场的统计量，再对同工况作差。21 组中，最大时均风速的差最多为 ${fmt(maxDelta('vmax'))} m/s。湍流强度全域均值（固体取零）的差最多为 ${fmt(100*maxDelta('tiMean'))} 个百分点，峰值的差最多为 ${fmt(100*maxDelta('tiMax'))} 个百分点。局部极值对采样和扰动更敏感，这些汇总量不能证明瞬时涡结构逐格一致。

另选 3 mm 净距直板、2 m/s 复算加密网格。两档网格的同一工况如下。

| 格距 | WebGPU 压降 | Metal 压降 | WebGPU 铝温 | Metal 铝温 | 浏览器热量偏差 |
|---|---:|---:|---:|---:|---:|
${[batch.cases.find(c=>c.id==='plate4-2'),f].map(c=>`| ${1/c.res} mm | ${fmt(c.dp)} Pa | ${fmt(ref(c).dp)} Pa | ${fmt(peak(c))} °C | ${fmt(peak(ref(c)))} °C | ${fmt(100*c.energyErr)}% |`).join('\n')}

这两行分别检验实现一致性。跨行观察到的变化反映网格敏感性。不能据此推断所有布局已经收敛，也不能代替实体风洞标定。

[下载逐工况 CSV](data/web-check.csv) · [标准网格记录](../results/web-all.json) · [加密网格记录](../results/web-fine.json)

两项批量测试结束后，运行 \`npm run report:web\` 可从本地结果刷新本节、附图和 CSV。计时数据受并发测试影响。
<!-- check:end -->`;
const file='docs/WEB.md';
const doc=fs.readFileSync(file,'utf8');
assert(doc.includes('<!-- check:start -->'));
fs.writeFileSync(file,doc.replace(/<!-- check:start -->[\s\S]+?<!-- check:end -->/,summary));
console.log(summary);
