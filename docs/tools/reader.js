const cases=/*CASES*/;
const $=s=>document.querySelector(s);
const input=$('#budget');
function recalc(){
 const p=Number(input.value),eligible=cases.filter(c=>c.dp<=p).sort((a,b)=>a.peak-b.peak),best=eligible[0];
 $('#limit').textContent=p.toFixed(2)+' Pa';
 document.querySelectorAll('[data-p]').forEach(b=>b.setAttribute('aria-pressed',String(Number(b.dataset.p)===p)));
 $('#budgetList').replaceChildren(...cases.map(c=>{
   const row=document.createElement('div'),over=c.dp>p;
   row.className=c===best?'best':over?'over':'ok';
   const text=[c.name,c.peak.toFixed(1)+' °C',c.dp.toFixed(2)+' Pa',over?'超出预算':c===best?'最低铝温':'满足预算'];
   for(const s of text){const a=document.createElement('span');a.textContent=s;row.append(a)}
   return row;
 }));
 $('#conclusion').textContent=best?'满足条件的方案有 '+eligible.length+' 组，优先考虑'+best.name+'。':'暂无满足预算的加密方案。';
}
input.oninput=recalc;
document.querySelectorAll('[data-p]').forEach(b=>b.onclick=()=>{input.value=b.dataset.p;recalc()});recalc();
$('#print').onclick=()=>window.print();
const modal=$('#media');
document.querySelectorAll('figure button').forEach(b=>b.onclick=()=>{
 const img=b.querySelector('img').cloneNode();
 img.onclick=()=>img.classList.toggle('large');
 $('#imageView').replaceChildren(img);modal.querySelector('p').textContent=b.nextElementSibling.innerText;
 modal.showModal();
});
modal.addEventListener('click',e=>{if(e.target===modal)modal.close()});
const small=window.matchMedia('(max-width: 950px)');
const toc=$('details');
const mode=()=>toc.open=!small.matches;
mode();small.addEventListener('change',mode);
const items=[...document.querySelectorAll('nav a')];
items.forEach(a=>a.addEventListener('click',()=>{if(small.matches)toc.open=false}));
function update(){
 let now=items[0];
 items.forEach(a=>{if($(a.hash).getBoundingClientRect().top<150)now=a});
 items.forEach(a=>a.classList.toggle('active',a===now));
 $('#readline').style.width=(100*window.scrollY/Math.max(1,document.documentElement.scrollHeight-innerHeight))+'%';
}
addEventListener('scroll',update,{passive:true});addEventListener('resize',update);update();
