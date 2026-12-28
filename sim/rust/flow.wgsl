// Ping-pong buffers contain f_i - w_i. The JS loader specializes the direction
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
