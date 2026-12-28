#include <metal_stdlib>
using namespace metal;
// x streamwise, y upward, z across the tunnel. Shift f_i by the rest weight
// to keep small pressure differences well resolved in single precision.
struct Params { uint nx, ny, nz, n; float tau, acc, cs2, invSamples; };
constant int3 e[19]={
 {0,0,0},{1,0,0},{-1,0,0},{0,1,0},{0,-1,0},{0,0,1},{0,0,-1},
 {1,1,0},{-1,-1,0},{1,-1,0},{-1,1,0},{1,0,1},{-1,0,-1},{1,0,-1},{-1,0,1},
 {0,1,1},{0,-1,-1},{0,1,-1},{0,-1,1}};
inline float w(int i){return i==0 ? 1.f/3.f : (i<7? 1.f/18.f : 1.f/36.f);}
kernel void initFlow(device float *f [[buffer(0)]], device const uchar *solid [[buffer(1)]], constant Params &p [[buffer(2)]],
                     uint id [[thread_position_in_grid]]) {
 if(id>=p.n || solid[id])return;
 float z=id/(p.nx*p.ny), y=id/p.nx%p.ny;
 float3 u=float3(0.034f,0.0006f*sin(z*0.567f),0.0007f*cos(y*0.456f));
 for (int i=0;i<19;i++){
    float q=dot(float3(e[i]),u);
    f[id+i*p.n]=w(i)*(3.f*q+4.5f*q*q-1.5f*dot(u,u));
 }
}
// Regularized second-order Hermite projection: remove non-hydrodynamic modes.
// Acceleration adds the exact difference of equilibria after collision.
kernel void stepFlow(device const float *f [[buffer(0)]], device float *g [[buffer(1)]], device const uchar *solid [[buffer(2)]],
                     constant Params &p [[buffer(5)]], device float4 *instant [[buffer(3)]], device float *nut [[buffer(4)]],
                     uint id [[thread_position_in_grid]]) {
 if(id>=p.n || solid[id])return;
 int nx=p.nx,ny=p.ny,nxy=nx*ny;
 int x=id%p.nx,y=(id/p.nx)%p.ny,z=id/(p.nx*p.ny);
 float dr=f[id]; float3 j=0.f,diag=0.f,off=0.f;
 #pragma unroll
 for(int i=1;i<19;i++){
    int3 d=e[i];
    int k=int(id)-d.x-d.y*nx-d.z*nxy;
    k+=(x-d.x<0? nx: (x-d.x>=nx?-nx:0));
    bool wall=uint(y-d.y)>=p.ny || uint(z-d.z)>=p.nz;
    float a=(wall || solid[k])? f[id+((i%2)?i+1:i-1)*p.n]:f[k+i*p.n];
    float3 v=float3(d);
    dr+=a; j+=v*a; diag+=v*v*a; off+=v.xyz*v.yzx*a;
 }
 float rho=1.f+dr; float3 u=j/rho;
 diag-=dr*(1.f/3.f)+j*u; off-=j.xyz*u.yzx;
 float pi=sqrt(dot(diag,diag)+2.f*dot(off,off));
 float tau=0.5f*(p.tau+sqrt(p.tau*p.tau+25.455844f*p.cs2*pi/rho));
 float h=4.5f*(1.f-1.f/tau);
 instant[id]=float4(u.x+p.acc*0.5f,u.y,u.z,dr);
 nut[id]=(tau-p.tau)/3.f;
 u.x+=p.acc;
 float a=dr-1.5f*rho*dot(u,u)-h*(diag.x+diag.y+diag.z)/3.f;
 #pragma unroll
 for(int i=0;i<19;i++){
    float3 v=float3(e[i]);
    float q=dot(v,u);
    float m=dot(v*v,diag)+2.f*dot(v.xyz*v.yzx,off);
    g[id+i*p.n]=w(i)*(a+rho*(3.f*q+4.5f*q*q)+h*m);
 }
}
kernel void reduceFlow(device const float4 *u [[buffer(0)]],device float *out [[buffer(1)]],constant Params &p [[buffer(2)]],
 uint id [[thread_position_in_grid]],uint lid [[thread_index_in_threadgroup]],uint group [[threadgroup_position_in_grid]]) {
 threadgroup float s[256];
 s[lid]=(id<p.n ? u[id].x:0.f);
 for(int l=128;l>0;l/=2){
    threadgroup_barrier(mem_flags::mem_threadgroup);
    if(lid<uint(l)) s[lid]+=s[lid+l];
 }
 if(lid==0) out[group]=s[0];
}
kernel void accumulate(device const float4 *u [[buffer(0)]],device const float *nu [[buffer(1)]],device float4 *avg [[buffer(2)]],
                       device float2 *sq [[buffer(3)]],constant Params &p [[buffer(4)]],uint id [[thread_position_in_grid]]) {
 if(id>=p.n)return;
 float4 v=u[id]; avg[id]+=v;
 sq[id]+=float2(dot(v.xyz,v.xyz),nu[id]);
}
