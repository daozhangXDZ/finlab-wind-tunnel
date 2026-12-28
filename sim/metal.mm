#import <Metal/Metal.h>
#include "core.hpp"
using Buf=id<MTLBuffer>;
using Pipe=id<MTLComputePipelineState>;
struct Params { unsigned nx,ny,nz,n; float tau,acc,cs2,invSamples; };
void flow(Grid& a){@autoreleasepool{
 id<MTLDevice> dev=MTLCreateSystemDefaultDevice();
 if(!dev)throw runtime_error("Metal GPU missing");
 auto queue=[dev newCommandQueue];
 NSString *src=[NSString stringWithContentsOfFile:@"sim/flow.metal" encoding:NSUTF8StringEncoding error:nil];
 NSError *err=nil;
 auto lib=[dev newLibraryWithSource:src options:nil error:&err];
 if(!lib){NSLog(@"%@",err);throw runtime_error("MSL compilation");}
 auto make=[&](NSString *name)->Pipe{
    auto fn=[lib newFunctionWithName:name]; NSError *error=nil;
    auto pipe=[dev newComputePipelineStateWithFunction:fn error:&error];
    if(!pipe){ NSLog(@"%@",error);throw runtime_error("pipeline");} return pipe;
 };
 auto init=make(@"initFlow"),step=make(@"stepFlow"),reduce=make(@"reduceFlow"),accum=make(@"accumulate");
 int n=a.n, groups=(n+255)/256;
 auto alloc=[&](long size)->Buf{Buf b=[dev newBufferWithLength:size options:MTLResourceStorageModeShared];if(!b)throw runtime_error("GPU memory");return b;};
 Buf f=alloc(n*76L),g=alloc(n*76L),s=alloc(n),v=alloc(n*16L),nu=alloc(n*4L),avg=alloc(n*16L),sq=alloc(n*8L),sum=alloc(groups*4);
 memcpy(s.contents,a.s.data(),n);
 const double bulk=.040, c=a.U/bulk;
 Params p={(unsigned)a.nx,(unsigned)a.ny,(unsigned)a.nz,(unsigned)a.n,float(.5+3*nu0/(a.dx*c)),0.00001f/a.r,.16f*.16f,0.f};
 double force=0.,mean1=0.,mean2=0.,lastErr=0.;
 int block=32, total=round(144*a.r/bulk*2.0/block)*block, start=total*5/8;
 start=(start/block)*block;
 int samples=0;
 if(getenv("CYCLES")){total=round(144*a.r/bulk*atof(getenv("CYCLES"))/block)*block;start=(total*5/8/block)*block;}
 auto t=chrono::steady_clock::now();
 for(int j=0;j<total;j+=block){@autoreleasepool{
    auto cmd=[queue commandBuffer];
    auto enc=[cmd computeCommandEncoder];
    auto run=[&](Pipe pipe,initializer_list<Buf> args){
        [enc setComputePipelineState:pipe];int b=0;
        for(Buf arg:args)[enc setBuffer:arg offset:0 atIndex:b++];
        [enc setBytes:&p length:sizeof(p) atIndex:b];
        [enc dispatchThreadgroups:MTLSizeMake(groups,1,1) threadsPerThreadgroup:MTLSizeMake(256,1,1)];
    };
    if(!j)run(init,{f,s});
    for(int l=0;l<block;l++){
        run(step,{f,g,s,v,nu});swap(f,g);
        if(j>=start && l%8==7){run(accum,{v,nu,avg,sq});samples++;}
    }
    run(reduce,{v,sum});
    [enc endEncoding];[cmd commit];[cmd waitUntilCompleted];
    if(cmd.error){NSLog(@"%@",cmd.error);throw runtime_error("GPU failure");}
    double vel=0; for(int i=0;i<groups;i++)vel+=((float*)sum.contents)[i];vel/=n;
    if(!isfinite(vel)||abs(vel)>.20)throw runtime_error("unstable flow");
    if(j>=start){
       force+=p.acc;
       if(j<(total+start)/2)mean1+=p.acc;else mean2+=p.acc;
    }
    // PI controller, fixed cross-sectional volume flow
    double e=bulk-vel;
    p.acc=clamp(p.acc+(.18*(e-lastErr)+.013*e)/block,-.00012,.00018);
    lastErr=e;
    if(j%(block*25)==0||j+block==total){
       double time=chrono::duration<double>(chrono::steady_clock::now()-t).count();
       printf("flow %d/%d  %.4f m/s  %.3f Pa  %.1fs\n",j+block,total,vel*c,p.acc*rho0*c*c*a.nx,time);fflush(stdout);
    }
 }}
 a.dp=force*block/(total-start)*rho0*c*c*a.nx;
 int m=(total-start)/block;
 a.stationarity=abs(mean1/((m+1)/2)-mean2/(m/2))/abs(force/m);
 a.steps=total;a.samples=samples;a.duration=total*a.dx/c;
 a.umax=0;a.tiMean=0;a.tiMax=0;
 vector<double> flux(a.nx);
 for(int i=0;i<n;i++){
    auto val=((Vec*)avg.contents)[i];auto mom=((Stats*)sq.contents)[i];
    double ux=val.x/samples,uy=val.y/samples,uz=val.z/samples;
    double norm=ux*ux+uy*uy+uz*uz;
    a.umax=max(a.umax,c*sqrt(norm));
    a.u[i]={float(ux*c),float(uy*c),float(uz*c),float(val.p/samples*rho0*c*c/3)};
    auto last=((Vec*)v.contents)[i];
    a.instant[i]={float(last.x*c),float(last.y*c),float(last.z*c),float(last.p*rho0*c*c/3)};
    a.ti[i]=sqrt(max(0.,mom.sq/samples-norm)/3)/bulk;
    a.eddy[i]=mom.eddy/samples*c*a.dx;
    a.tiMean+=a.ti[i]/n; a.tiMax=max(a.tiMax,double(a.ti[i]));
    flux[i%a.nx]+=ux*c;
 }
 a.massErr=0;for(double q:flux)a.massErr=max(a.massErr,abs(q/(a.U*a.ny*a.nz)-1));
 printf("dp=%.4f Pa, errQ=%.5f, dP drift=%.4f, peak U=%.4f, TI=%.4f max=%.4f\n",a.dp,a.massErr,a.stationarity,a.umax,a.tiMean,a.tiMax);fflush(stdout);
}}
