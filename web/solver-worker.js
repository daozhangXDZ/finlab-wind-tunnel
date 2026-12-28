var G=["x","z","l","w","h"],$=e=>Math.round(e*2)/2,W=e=>e&&G.every(t=>Number.isFinite(e[t])&&$(e[t])===e[t])&&e.x>=0&&e.z>=0&&e.w>=.5&&e.l>=.5&&e.h>=1&&e.h<=26&&e.x+e.l<=64&&e.z+e.w<=48,Y=(e,t)=>e.x+e.l<t.x||t.x+t.l<e.x||e.z+e.w<t.z||t.z+t.w<e.z;function F(e){if(!Array.isArray(e)||e.length<1||e.length>96)throw Error("\u8BF7\u4FDD\u7559 1 \u81F3 96 \u7247\u9CCD\u7247");return e.map((t,c)=>{if(!W(t))throw Error("\u8D85\u51FA\u5E95\u677F\u6216\u9AD8\u5EA6\u8303\u56F4\uFF0C\u8BF7\u6309 0.5 mm \u7F16\u8F91");for(let a=0;a<c;a++)if(!Y(t,e[a]))throw Error("\u7247\u95F4\u81F3\u5C11\u7559\u51FA 0.5 mm \u7A7A\u9699");return Object.fromEntries(G.map(a=>[a,t[a]]))})}function I(e,t,c){let a=F(t);return new Uint16Array(e.memory.buffer,e.design_buffer(),a.length*5).set(a.flatMap(r=>G.map(f=>r[f]*2))),e.init_design(a.length,c)}var L=`// Ping-pong buffers contain f_i - w_i. The JS loader specializes the direction
// loops with the exact D3Q19 table exported by Rust, before pipeline creation.
struct Params { nx:u32, ny:u32, nz:u32, n:u32, tau:f32, acc:f32, cs2:f32, pad:f32 }
@group(0) @binding(0) var<uniform> p:Params;
@group(0) @binding(1) var<storage,read_write> f:array<f32>;
@group(0) @binding(2) var<storage,read_write> g:array<f32>;
@group(0) @binding(3) var<storage,read> solid:array<u32>;
@group(0) @binding(4) var<storage,read_write> last:array<vec4f>;
@group(0) @binding(5) var<storage,read_write> nut:array<f32>;
@group(0) @binding(6) var<storage,read_write> avg:array<vec4f>;
@group(0) @binding(7) var<storage,read_write> stats:array<vec2f>;
@group(0) @binding(8) var<storage,read_write> sums:array<f32>;

@compute @workgroup_size(256)
fn initialize(@builtin(global_invocation_id) gid:vec3u) {
    let id=gid.x;
    if (id>=p.n || solid[id]!=0u) {return;}
    let z=f32(id/(p.nx*p.ny));
    let y=f32((id/p.nx)%p.ny);
    let u=vec3f(0.034,0.0006*sin(z*0.567),0.0007*cos(y*0.456));
    // INIT
}

@compute @workgroup_size(256)
fn collide(@builtin(global_invocation_id) gid:vec3u) {
    let id=gid.x;
    if (id>=p.n || solid[id]!=0u) {return;}
    let nx=i32(p.nx);
    let nxy=i32(p.nx*p.ny);
    let x=i32(id%p.nx);
    let y=i32(id/p.nx%p.ny);
    let z=i32(id)/nxy;
    var dr=f[id];
    var j=vec3f(0);
    var diag=vec3f(0);
    var off=vec3f(0);
    // PULL
    let rho=1.+dr;
    var u=j/rho;
    diag-=dr*(1./3.)+j*u;
    off-=j*u.yzx;
    let pi=sqrt(dot(diag,diag)+2.*dot(off,off));
    let tau=0.5*(p.tau+sqrt(p.tau*p.tau+25.455844*p.cs2*pi/rho));
    let h=4.5*(1.-1./tau);
    last[id]=vec4f(u.x+p.acc*0.5,u.y,u.z,dr);
    nut[id]=(tau-p.tau)/3.;
    u.x+=p.acc;
    let a=dr-1.5*rho*dot(u,u)-h*(diag.x+diag.y+diag.z)/3.;
    // STORE
}

@compute @workgroup_size(256)
fn sampleFlow(@builtin(global_invocation_id) gid:vec3u){
    let id=gid.x;
    if (id>=p.n){return;}
    let v=last[id];
    avg[id]+=v;
    stats[id]+=vec2f(dot(v.xyz,v.xyz),nut[id]);
}
var<workgroup> tmp:array<f32,256>;
@compute @workgroup_size(256)
fn reduce(@builtin(global_invocation_id) gid:vec3u,@builtin(local_invocation_index) lid:u32,@builtin(workgroup_id) group:vec3u){
    var t=0.;
    if(gid.x<p.n){t=last[gid.x].x;}
    tmp[lid]=t;
    for(var width=128u;width>0u;width/=2u){
        workgroupBarrier();
        if(lid<width){tmp[lid]+=tmp[lid+width];}
    }
    if(lid==0u){sums[group.x]=tmp[0];}
}
`;function Q(e){let t=new Int32Array(e.memory.buffer,e.directions(),57),c="",a="",m="";for(let r=0;r<19;r++){let f="vec3i("+t.slice(3*r,3*r+3).join(",")+")",y="(1. / "+(r===0?3:r<7?18:36)+".)",o=r+"u*p.n",n=(r%2?r+1:r-1)+"u*p.n";c+="{ let q=dot(vec3f("+f+"),u); f[id+"+o+"]="+y+`*(3.*q+4.5*q*q-1.5*dot(u,u)); }
`,r&&(a+=`{
      let d=${f};
      var k=i32(id)-d.x-d.y*nx-d.z*nxy;
      if(x-d.x<0){k+=nx;}else if(x-d.x>=nx){k-=nx;}
      var val:f32;
      if(u32(y-d.y)>=p.ny || u32(z-d.z)>=p.nz || solid[u32(k)]!=0u){
        val=f[id+${n}];
      }else{val=f[u32(k)+${o}];}
      let v=vec3f(d);
      dr+=val; j+=v*val; diag+=v*v*val; off+=v*v.yzx*val;
    }
`),m+=`{
      let v=vec3f(${f});
      let q=dot(v,u);
      let m=dot(v*v,diag)+2.*dot(v*v.yzx,off);
      g[id+${o}]=${y}*(a+rho*(3.*q+4.5*q*q)+h*m);
    }
`}return L.replace("// INIT",c).replace("// PULL",a).replace("// STORE",m)}async function H(e,t,c){let a=await navigator.gpu?.requestAdapter({powerPreference:"high-performance"});if(!a)throw Error("\u5F53\u524D\u6D4F\u89C8\u5668\u6CA1\u6709\u53EF\u7528\u7684 WebGPU \u8BBE\u5907\uFF0C\u8BF7\u68C0\u67E5\u786C\u4EF6\u52A0\u901F\u6216\u4F7F\u7528 CPU\u3002");let m={maxStorageBufferBindingSize:76*t,maxBufferSize:76*t};for(let[s,l]of Object.entries(m))if(a.limits[s]<l)throw Error("\u8BBE\u5907\u7684\u5355\u7F13\u51B2\u533A\u4E0A\u9650\u4E0D\u8DB3\uFF0C\u65E0\u6CD5\u4F7F\u7528\u5F53\u524D\u7F51\u683C\u3002");let r=await a.requestDevice({requiredLimits:m}),f;r.onuncapturederror=s=>{f=s.error.message},r.lost.then(s=>{f="WebGPU \u8BBE\u5907\u4E2D\u65AD "+s.message});let y=Math.ceil(t/256),o=GPUBufferUsage,n=(s,l)=>r.createBuffer({size:s,usage:l}),h=(s,l)=>new Uint8Array(e.memory.buffer,e.buffer(s),l);try{r.pushErrorScope("out-of-memory"),r.pushErrorScope("validation");let s=o.STORAGE,l=s|o.COPY_SRC,M=n(32,o.UNIFORM|o.COPY_DST),x=n(76*t,s),C=n(76*t,s),b=n(4*t,s|o.COPY_DST),z=n(16*t,l),R=n(4*t,s),k=n(16*t,l),j=n(8*t,l),_=n(4*y,l),E=n(4*y,o.COPY_DST|o.MAP_READ),D=r.createShaderModule({code:Q(e)}),U=(await D.getCompilationInfo()).messages.filter(i=>i.type==="error");if(U.length)throw Error(U.map(i=>i.lineNum+" "+i.message).join(`
`));let O=r.createBindGroupLayout({entries:Array.from({length:9},(i,p)=>({binding:p,visibility:GPUShaderStage.COMPUTE,buffer:{type:p===0?"uniform":p===3?"read-only-storage":"storage"}}))}),T=r.createPipelineLayout({bindGroupLayouts:[O]}),S=await Promise.all(["initialize","collide","sampleFlow","reduce"].map(i=>r.createComputePipelineAsync({layout:T,compute:{module:D,entryPoint:i}}))),B=(i,p)=>r.createBindGroup({layout:O,entries:[M,i,p,b,z,R,k,j,_].map((g,v)=>({binding:v,resource:{buffer:g}}))}),d=[B(x,C),B(C,x)],u=await r.popErrorScope(),P=await r.popErrorScope();if(u||P)throw Error((u||P).message);r.queue.writeBuffer(b,0,h(0,b.size));let q=e.block_size(),w=e.sample_start();for(let i=0;i<e.step_count();i+=q){let v=function(A,N=0){g.setPipeline(S[A]),g.setBindGroup(0,d[N]),g.dispatchWorkgroups(y)};r.queue.writeBuffer(M,0,h(4,32));let p=r.createCommandEncoder(),g=p.beginComputePass();i||v(0);for(let A=0;A<q;A++)v(1,A%2),i>=w&&A%8===7&&v(2);if(v(3),g.end(),p.copyBufferToBuffer(_,0,E,0,_.size),r.queue.submit([p.finish()]),await E.mapAsync(GPUMapMode.READ),h(5,_.size).set(new Uint8Array(E.getMappedRange())),E.unmap(),f)throw Error(f);c(i+q,e.feedback())}for(let[i,p]of[[1,k],[2,z],[3,j]]){let g=n(p.size,o.COPY_DST|o.MAP_READ),v=r.createCommandEncoder();v.copyBufferToBuffer(p,0,g,0,p.size),r.queue.submit([v.finish()]),await g.mapAsync(GPUMapMode.READ),h(i,p.size).set(new Uint8Array(g.getMappedRange())),g.unmap(),g.destroy()}if(f)throw Error(f)}finally{r.destroy()}}async function K({mode:e,pitch:t,speed:c,fins:a,backend:m="gpu",res:r=2}){let f=performance.now();if(![2,4].includes(r)||r===4&&m!=="gpu")throw Error("\u52A0\u5BC6\u7F51\u683C\u9700\u8981 WebGPU");let y=await fetch(new URL(r===4?"finlab-fine.wasm":"finlab.wasm",self.location.href));if(!y.ok)throw Error("\u65E0\u6CD5\u52A0\u8F7D finlab.wasm");let{instance:{exports:o}}=await WebAssembly.instantiate(await y.arrayBuffer()),n=e==="custom";n&&(a=F(a));let h=n?I(o,a,c):o.init(["plate","offset","pin","duct"].indexOf(e),t,c);if(!h||o.step_count()!==7200*r||!["gpu","cpu"].includes(m))throw Error("\u65E0\u6548\u7684\u7B97\u4F8B\u53C2\u6570");let s=o.step_count(),l=(s-o.sample_start())/8,M=(d,u)=>{if(!Number.isFinite(u))throw Error("\u6D41\u573A\u53D1\u6563\uFF0C\u8BA1\u7B97\u5DF2\u4E2D\u6B62");self.postMessage({type:"progress",stage:"flow",step:d,steps:s,velocity:u})};if(m==="gpu")await H(o,h,M);else for(let d=o.block_size();d<=s;d+=o.block_size())M(d,o.cpu_block());if(!o.finish_flow())throw Error("\u6D41\u573A\u7EDF\u8BA1\u5931\u8D25");let x=()=>Array.from(new Float64Array(o.memory.buffer,o.buffer(6),11));if(e==="duct"){self.postMessage({type:"duct",gradient:x()[0]*r/.008});return}self.postMessage({type:"progress",stage:"heat",step:0}),o.prepare_heat();for(let d=1;;d++){let u=o.heat_step();if(u<0)throw Error("\u70ED\u8026\u5408\u672A\u5728 32 \u8F6E\u5185\u6536\u655B\uFF0C\u7ED3\u679C\u5DF2\u4E22\u5F03");if(self.postMessage({type:"progress",stage:"heat",step:d,rise:x()[1]}),u===1)break}let[C,b,z,R,k,j,_,E,D,U,O]=x();if(!x().every(Number.isFinite)||R>=.04||Math.abs(k)>=.025||U>=1e-4||!(b>z&&z>0))throw Error("\u7ED3\u679C\u672A\u901A\u8FC7\u6D41\u91CF\u3001\u70ED\u91CF\u6216\u6B8B\u5DEE\u68C0\u67E5");let T=o.pack();if(!T)throw Error("\u573A\u503C\u8D85\u51FA int16 \u53EF\u8868\u793A\u7684\u8303\u56F4");let S=o.memory.buffer.slice(o.buffer(7),o.buffer(7)+T),B={id:(n?"custom-"+crypto.randomUUID():e+t)+"-"+c+(r===4?"x":""),mode:e,...n?{fins:a}:{pitch:t},speed:c,res:r,cells:h,steps:s,samples:l,dp:C,rise:b,out:z,massErr:R,energyErr:k,drift:j,vmax:_,tiMax:E,tiMean:D,cgResidual:U,duration:O,backend:m,seconds:(performance.now()-f)/1e3};if(n){let d=new Uint32Array(o.memory.buffer,o.buffer(0),h),u=new Int16Array(S),P=0;for(let w=0;w<h;w++)if(d[w]){let i=w*9;if(u[i]||u[i+1]||u[i+2]||u[i+4]||u[i+5]||u[i+6])throw Error("\u56FA\u4F53\u5185\u90E8\u51FA\u73B0\u975E\u96F6\u901F\u5EA6");P++}let q=a.reduce((w,i)=>w+i.l*i.w*i.h,0);if(P!==q*r**3)throw Error("\u9CCD\u7247\u4F53\u79EF\u4E0E\u6C42\u89E3\u7F51\u683C\u4E0D\u4E00\u81F4");B.finCells=P}self.postMessage({type:"result",meta:B,data:S},[S])}self.onmessage=({data:e})=>K(e).catch(t=>self.postMessage({type:"error",message:t.message}));
