import {setupCustom,checkDesign} from '../../src/design.js';
import shader from './flow.wgsl';

function specialize(wasm){
  const dirs=new Int32Array(wasm.memory.buffer,wasm.directions(),57);
  let init='',pull='',store='';
  for(let i=0;i<19;i++){
    const v='vec3i('+dirs.slice(3*i,3*i+3).join(',')+')';
    const w='(1. / '+(i===0?3:i<7?18:36)+'.)';
    const offset=i+'u*p.n', opposite=(i%2?i+1:i-1)+'u*p.n';
    init+='{ let q=dot(vec3f('+v+'),u); f[id+'+offset+']='+w+'*(3.*q+4.5*q*q-1.5*dot(u,u)); }\n';
    if(i)pull+=`{
      let d=${v};
      var k=i32(id)-d.x-d.y*nx-d.z*nxy;
      if(x-d.x<0){k+=nx;}else if(x-d.x>=nx){k-=nx;}
      var val:f32;
      if(u32(y-d.y)>=p.ny || u32(z-d.z)>=p.nz || solid[u32(k)]!=0u){
        val=f[id+${opposite}];
      }else{val=f[u32(k)+${offset}];}
      let v=vec3f(d);
      dr+=val; j+=v*val; diag+=v*v*val; off+=v*v.yzx*val;
    }\n`;
    store+=`{
      let v=vec3f(${v});
      let q=dot(v,u);
      let m=dot(v*v,diag)+2.*dot(v*v.yzx,off);
      g[id+${offset}]=${w}*(a+rho*(3.*q+4.5*q*q)+h*m);
    }\n`;
  }
  return shader.replace('// INIT',init).replace('// PULL',pull).replace('// STORE',store);
}

async function gpuFlow(w,n,notify){
  const adapter=await navigator.gpu?.requestAdapter({powerPreference:'high-performance'});
  if(!adapter)throw Error('当前浏览器没有可用的 WebGPU 设备，请检查硬件加速或使用 CPU。');
  const requiredLimits={maxStorageBufferBindingSize:76*n,maxBufferSize:76*n};
  for(const [name,size] of Object.entries(requiredLimits)){
    if(adapter.limits[name]<size)throw Error('设备的单缓冲区上限不足，无法使用当前网格。');
  }
  const device=await adapter.requestDevice({requiredLimits});
  let issue;
  device.onuncapturederror=e=>{issue=e.error.message};
  device.lost.then(info=>{issue='WebGPU 设备中断 '+info.message});
  const groups=Math.ceil(n/256), B=GPUBufferUsage;
  const buf=(size,usage)=>device.createBuffer({size,usage});
  const input=(id,size)=>new Uint8Array(w.memory.buffer,w.buffer(id),size);
  try{
    device.pushErrorScope('out-of-memory');
    device.pushErrorScope('validation');
    const storage=B.STORAGE, download=storage|B.COPY_SRC;
    const params=buf(32,B.UNIFORM|B.COPY_DST), f=buf(76*n,storage), g=buf(76*n,storage);
    const mask=buf(4*n,storage|B.COPY_DST), last=buf(16*n,download), nut=buf(4*n,storage);
    const avg=buf(16*n,download), stats=buf(8*n,download), sums=buf(4*groups,download);
    const cpuRead=buf(4*groups,B.COPY_DST|B.MAP_READ);
    const module=device.createShaderModule({code:specialize(w)});
    const errors=(await module.getCompilationInfo()).messages.filter(m=>m.type==='error');
    if(errors.length)throw Error(errors.map(m=>m.lineNum+' '+m.message).join('\n'));
    const layout=device.createBindGroupLayout({entries:Array.from({length:9},(_,binding)=>({
      binding,visibility:GPUShaderStage.COMPUTE,buffer:{type:binding===0?'uniform':binding===3?'read-only-storage':'storage'}
    }))});
    const pipelineLayout=device.createPipelineLayout({bindGroupLayouts:[layout]});
    const pipes=await Promise.all(['initialize','collide','sampleFlow','reduce'].map(entryPoint=>
      device.createComputePipelineAsync({layout:pipelineLayout,compute:{module,entryPoint}})));
    const bind=(a,b)=>device.createBindGroup({layout,entries:[params,a,b,mask,last,nut,avg,stats,sums]
      .map((buffer,binding)=>({binding,resource:{buffer}}))});
    const bindings=[bind(f,g),bind(g,f)];
    const validation=await device.popErrorScope(), memory=await device.popErrorScope();
    if(validation||memory)throw Error((validation||memory).message);
    device.queue.writeBuffer(mask,0,input(0,mask.size));
    const block=w.block_size(), start=w.sample_start();
    for(let j=0;j<w.step_count();j+=block){
      device.queue.writeBuffer(params,0,input(4,32));
      const encoder=device.createCommandEncoder(),pass=encoder.beginComputePass();
      function dispatch(i,parity=0){
        pass.setPipeline(pipes[i]);pass.setBindGroup(0,bindings[parity]);pass.dispatchWorkgroups(groups);
      }
      if(!j)dispatch(0);
      for(let i=0;i<block;i++){
        dispatch(1,i%2);
        if(j>=start && i%8===7)dispatch(2);
      }
      dispatch(3);pass.end();
      encoder.copyBufferToBuffer(sums,0,cpuRead,0,sums.size);
      device.queue.submit([encoder.finish()]);
      await cpuRead.mapAsync(GPUMapMode.READ);
      input(5,sums.size).set(new Uint8Array(cpuRead.getMappedRange()));
      cpuRead.unmap();
      if(issue)throw Error(issue);
      notify(j+block,w.feedback());
    }
    for(const [id,src] of [[1,avg],[2,last],[3,stats]]){
      const dst=buf(src.size,B.COPY_DST|B.MAP_READ);
      const cmd=device.createCommandEncoder();
      cmd.copyBufferToBuffer(src,0,dst,0,src.size);
      device.queue.submit([cmd.finish()]);
      await dst.mapAsync(GPUMapMode.READ);
      input(id,src.size).set(new Uint8Array(dst.getMappedRange()));
      dst.unmap();dst.destroy();
    }
    if(issue)throw Error(issue);
  }finally{device.destroy()}
}

async function solve({mode,pitch,speed,fins,backend='gpu',res:resolution=2}){
  const started=performance.now();
  if(![2,4].includes(resolution)||(resolution===4&&backend!=='gpu'))throw Error('加密网格需要 WebGPU');
  const res=await fetch(new URL(resolution===4?'finlab-fine.wasm':'finlab.wasm',self.location.href));
  if(!res.ok)throw Error('无法加载 finlab.wasm');
  const {instance:{exports:w}}=await WebAssembly.instantiate(await res.arrayBuffer());
  const custom=mode==='custom';
  if(custom)fins=checkDesign(fins);
  const n=custom?setupCustom(w,fins,speed):w.init(['plate','offset','pin','duct'].indexOf(mode),pitch,speed);
  if(!n||w.step_count()!==7200*resolution||!['gpu','cpu'].includes(backend))throw Error('无效的算例参数');
  const steps=w.step_count(),samples=(steps-w.sample_start())/8;
  const notify=(step,velocity)=>{
    if(!Number.isFinite(velocity))throw Error('流场发散，计算已中止');
    self.postMessage({type:'progress',stage:'flow',step,steps,velocity});
  };
  if(backend==='gpu')await gpuFlow(w,n,notify);
  else for(let j=w.block_size();j<=steps;j+=w.block_size())notify(j,w.cpu_block());
  if(!w.finish_flow())throw Error('流场统计失败');
  const report=()=>Array.from(new Float64Array(w.memory.buffer,w.buffer(6),11));
  if(mode==='duct'){
    self.postMessage({type:'duct',gradient:report()[0]*resolution/0.008});
    return;
  }
  self.postMessage({type:'progress',stage:'heat',step:0});
  w.prepare_heat();
  for(let i=1;;i++){
    const status=w.heat_step();
    if(status<0)throw Error('热耦合未在 32 轮内收敛，结果已丢弃');
    self.postMessage({type:'progress',stage:'heat',step:i,rise:report()[1]});
    if(status===1)break;
  }
  const [dp,rise,out,massErr,energyErr,drift,vmax,tiMax,tiMean,cgResidual,duration]=report();
  if(!report().every(Number.isFinite)||massErr>=0.04||Math.abs(energyErr)>=0.025||cgResidual>=1e-4||!(rise>out&&out>0))
    throw Error('结果未通过流量、热量或残差检查');
  const size=w.pack();
  if(!size)throw Error('场值超出 int16 可表示的范围');
  const data=w.memory.buffer.slice(w.buffer(7),w.buffer(7)+size);
  const meta={id:(custom?'custom-'+crypto.randomUUID():mode+pitch)+'-'+speed+(resolution===4?'x':''),mode,...(custom?{fins}:{pitch}),speed,res:resolution,cells:n,steps,samples,dp,rise,out,massErr,
    energyErr,drift,vmax,tiMax,tiMean,cgResidual,duration,backend,seconds:(performance.now()-started)/1000};
  if(custom){
    const mask=new Uint32Array(w.memory.buffer,w.buffer(0),n),packed=new Int16Array(data);
    let cells=0;
    for(let i=0;i<n;i++)if(mask[i]){
      const k=i*9;
      if(packed[k]||packed[k+1]||packed[k+2]||packed[k+4]||packed[k+5]||packed[k+6])
        throw Error('固体内部出现非零速度');
      cells++;
    }
    const volume=fins.reduce((v,f)=>v+f.l*f.w*f.h,0);
    if(cells!==volume*resolution**3)throw Error('鳍片体积与求解网格不一致');
    meta.finCells=cells;
  }
  self.postMessage({type:'result',meta,data},[data]);
}
self.onmessage=({data})=>solve(data).catch(e=>self.postMessage({type:'error',message:e.message}));
