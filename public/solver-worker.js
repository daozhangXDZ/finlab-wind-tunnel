var O=`// Ping-pong buffers contain f_i - w_i. The JS loader specializes the direction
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
`;function I(a){let t=new Int32Array(a.memory.buffer,a.directions(),57),v="",l="",p="";for(let e=0;e<19;e++){let d="vec3i("+t.slice(3*e,3*e+3).join(",")+")",r="(1. / "+(e===0?3:e<7?18:36)+".)",s=e+"u*p.n",i=(e%2?e+1:e-1)+"u*p.n";v+="{ let q=dot(vec3f("+d+"),u); f[id+"+s+"]="+r+`*(3.*q+4.5*q*q-1.5*dot(u,u)); }
`,e&&(l+=`{
      let d=${d};
      var k=i32(id)-d.x-d.y*nx-d.z*nxy;
      if(x-d.x<0){k+=nx;}else if(x-d.x>=nx){k-=nx;}
      var val:f32;
      if(u32(y-d.y)>=p.ny || u32(z-d.z)>=p.nz || solid[u32(k)]!=0u){
        val=f[id+${i}];
      }else{val=f[u32(k)+${s}];}
      let v=vec3f(d);
      dr+=val; j+=v*val; diag+=v*v*val; off+=v*v.yzx*val;
    }
`),p+=`{
      let v=vec3f(${d});
      let q=dot(v,u);
      let m=dot(v*v,diag)+2.*dot(v*v.yzx,off);
      g[id+${s}]=${r}*(a+rho*(3.*q+4.5*q*q)+h*m);
    }
`}return O.replace("// INIT",v).replace("// PULL",l).replace("// STORE",p)}async function N(a,t,v){let l=await navigator.gpu?.requestAdapter({powerPreference:"high-performance"});if(!l)throw Error("\u5F53\u524D\u6D4F\u89C8\u5668\u6CA1\u6709\u53EF\u7528\u7684 WebGPU \u8BBE\u5907\uFF0C\u8BF7\u68C0\u67E5\u786C\u4EF6\u52A0\u901F\u6216\u4F7F\u7528 CPU\u3002");let p={maxStorageBufferBindingSize:76*t,maxBufferSize:76*t};for(let[o,u]of Object.entries(p))if(l.limits[o]<u)throw Error("\u8BBE\u5907\u7684\u5355\u7F13\u51B2\u533A\u4E0A\u9650\u4E0D\u8DB3\uFF0C\u65E0\u6CD5\u4F7F\u7528\u5F53\u524D\u7F51\u683C\u3002");let e=await l.requestDevice({requiredLimits:p}),d;e.onuncapturederror=o=>{d=o.error.message},e.lost.then(o=>{d="WebGPU \u8BBE\u5907\u4E2D\u65AD "+o.message});let r=Math.ceil(t/256),s=GPUBufferUsage,i=(o,u)=>e.createBuffer({size:o,usage:u}),b=(o,u)=>new Uint8Array(a.memory.buffer,a.buffer(o),u);try{e.pushErrorScope("out-of-memory"),e.pushErrorScope("validation");let o=s.STORAGE,u=o|s.COPY_SRC,A=i(32,s.UNIFORM|s.COPY_DST),E=i(76*t,o),h=i(76*t,o),x=i(4*t,o|s.COPY_DST),P=i(16*t,u),U=i(4*t,o),S=i(16*t,u),q=i(8*t,u),_=i(4*r,u),w=i(4*r,s.COPY_DST|s.MAP_READ),B=e.createShaderModule({code:I(a)}),M=(await B.getCompilationInfo()).messages.filter(n=>n.type==="error");if(M.length)throw Error(M.map(n=>n.lineNum+" "+n.message).join(`
`));let k=e.createBindGroupLayout({entries:Array.from({length:9},(n,f)=>({binding:f,visibility:GPUShaderStage.COMPUTE,buffer:{type:f===0?"uniform":f===3?"read-only-storage":"storage"}}))}),R=e.createPipelineLayout({bindGroupLayouts:[k]}),g=await Promise.all(["initialize","collide","sampleFlow","reduce"].map(n=>e.createComputePipelineAsync({layout:R,compute:{module:B,entryPoint:n}}))),y=(n,f)=>e.createBindGroup({layout:k,entries:[A,n,f,x,P,U,S,q,_].map((c,m)=>({binding:m,resource:{buffer:c}}))}),j=[y(E,h),y(h,E)],T=await e.popErrorScope(),G=await e.popErrorScope();if(T||G)throw Error((T||G).message);e.queue.writeBuffer(x,0,b(0,x.size));let C=a.block_size(),D=a.sample_start();for(let n=0;n<a.step_count();n+=C){let m=function(z,L=0){c.setPipeline(g[z]),c.setBindGroup(0,j[L]),c.dispatchWorkgroups(r)};e.queue.writeBuffer(A,0,b(4,32));let f=e.createCommandEncoder(),c=f.beginComputePass();n||m(0);for(let z=0;z<C;z++)m(1,z%2),n>=D&&z%8===7&&m(2);if(m(3),c.end(),f.copyBufferToBuffer(_,0,w,0,_.size),e.queue.submit([f.finish()]),await w.mapAsync(GPUMapMode.READ),b(5,_.size).set(new Uint8Array(w.getMappedRange())),w.unmap(),d)throw Error(d);v(n+C,a.feedback())}for(let[n,f]of[[1,S],[2,P],[3,q]]){let c=i(f.size,s.COPY_DST|s.MAP_READ),m=e.createCommandEncoder();m.copyBufferToBuffer(f,0,c,0,f.size),e.queue.submit([m.finish()]),await c.mapAsync(GPUMapMode.READ),b(n,f.size).set(new Uint8Array(c.getMappedRange())),c.unmap(),c.destroy()}if(d)throw Error(d)}finally{e.destroy()}}async function $({mode:a,pitch:t,speed:v,backend:l="gpu",res:p=2}){let e=performance.now();if(![2,4].includes(p)||p===4&&l!=="gpu")throw Error("\u52A0\u5BC6\u7F51\u683C\u9700\u8981 WebGPU");let d=await fetch(new URL(p===4?"finlab-fine.wasm":"finlab.wasm",self.location.href));if(!d.ok)throw Error("\u65E0\u6CD5\u52A0\u8F7D finlab.wasm");let{instance:{exports:r}}=await WebAssembly.instantiate(await d.arrayBuffer()),s=r.init(["plate","offset","pin","duct"].indexOf(a),t,v);if(!s||r.step_count()!==7200*p||!["gpu","cpu"].includes(l))throw Error("\u65E0\u6548\u7684\u7B97\u4F8B\u53C2\u6570");let i=r.step_count(),b=(i-r.sample_start())/8,o=(g,y)=>{if(!Number.isFinite(y))throw Error("\u6D41\u573A\u53D1\u6563\uFF0C\u8BA1\u7B97\u5DF2\u4E2D\u6B62");self.postMessage({type:"progress",stage:"flow",step:g,steps:i,velocity:y})};if(l==="gpu")await N(r,s,o);else for(let g=r.block_size();g<=i;g+=r.block_size())o(g,r.cpu_block());if(!r.finish_flow())throw Error("\u6D41\u573A\u7EDF\u8BA1\u5931\u8D25");let u=()=>Array.from(new Float64Array(r.memory.buffer,r.buffer(6),11));if(a==="duct"){self.postMessage({type:"duct",gradient:u()[0]*p/.008});return}self.postMessage({type:"progress",stage:"heat",step:0}),r.prepare_heat();for(let g=1;;g++){let y=r.heat_step();if(y<0)throw Error("\u70ED\u8026\u5408\u672A\u5728 32 \u8F6E\u5185\u6536\u655B\uFF0C\u7ED3\u679C\u5DF2\u4E22\u5F03");if(self.postMessage({type:"progress",stage:"heat",step:g,rise:u()[1]}),y===1)break}let[A,E,h,x,P,U,S,q,_,w,B]=u();if(!u().every(Number.isFinite)||x>=.04||Math.abs(P)>=.025||w>=1e-4||!(E>h&&h>0))throw Error("\u7ED3\u679C\u672A\u901A\u8FC7\u6D41\u91CF\u3001\u70ED\u91CF\u6216\u6B8B\u5DEE\u68C0\u67E5");let M=r.pack();if(!M)throw Error("\u573A\u503C\u8D85\u51FA int16 \u53EF\u8868\u793A\u7684\u8303\u56F4");let k=r.memory.buffer.slice(r.buffer(7),r.buffer(7)+M),R={id:a+t+"-"+v+(p===4?"x":""),mode:a,pitch:t,speed:v,res:p,cells:s,steps:i,samples:b,dp:A,rise:E,out:h,massErr:x,energyErr:P,drift:U,vmax:S,tiMax:q,tiMean:_,cgResidual:w,duration:B,backend:l,seconds:(performance.now()-e)/1e3};self.postMessage({type:"result",meta:R,data:k},[k])}self.onmessage=({data:a})=>$(a).catch(t=>self.postMessage({type:"error",message:t.message}));
