#include "core.hpp"
// Finite volume conjugate energy equation. Air uses time-averaged velocity
// and the mean SGS diffusivity. All temperatures here are rise above inlet.
struct Solid {
 int nb[6]={}; // index 0 is a dummy node
 double inv=0,diag=0,b=0;
};
struct Fluid { float w[6]={},inv=0; };
void thermal(Grid& a){
 const int X=a.nx,Y=a.ny,Z=a.nz,N=a.n,R=a.r, B=a.base,L=X*Y, D=X*B;
 const int off[6]={-1,1,-X,X,-L,L};
 auto plate=[&](int x,int z){return x>=32*R&&x<96*R;};
 auto baseId=[&](int x,int y,int z){return N+x+X*y+D*z;};
 auto &T=a.temp;
 const double H=kal*a.dx, W=2*kair*kal/(kair+kal)*a.dx, C=rho0*cp*a.dx*a.dx;
 vector<int> ids(T.size()),map(1,-1);
 for(int i=0;i<N;i++)if(a.s[i]){ids[i]=(int)map.size();map.push_back(i);}
 for(int z=0;z<Z;z++)for(int y=0;y<B;y++)for(int x=32*R;x<96*R;x++){
    int i=baseId(x,y,z);ids[i]=int(map.size());map.push_back(i);
 }
 const int M=(int)map.size();
 vector<Solid> A(M);
 vector<pair<int,int>> links;
 for(int k=1;k<M;k++){
    int i=map[k],x=i%X,y=i<N? i/X%Y:(i-N)/X%B-B,z=i<N?i/L:(i-N)/D;
    auto &node=A[k];
    if(y==-B && abs(x+.5-64*R)<12*R && abs(z+.5-24*R)<12*R)node.b=a.Q/((24*R)*(24*R));
    for(int d=0;d<6;d++){
       int xx=x+(d==1)-(d==0), yy=y+(d==3)-(d==2),zz=z+(d==5)-(d==4);
       if(zz<0||zz>=Z||yy<-B|| (yy<0&&!plate(xx,zz)))continue;
       int j=yy>=0?a.idx(xx,yy,zz):baseId(xx,yy+B,zz);
       if(ids[j]){node.nb[d]=ids[j];node.diag+=H;}
       else{links.emplace_back(k,j);node.diag+=W;}
    }
    double v=node.diag;
    for(int n:node.nb)if(n<k)v-=H*H*A[n].inv;
    node.inv=1/v;
 }
 vector<double> t(M),b(M),r(M),q(M),p(M),h(M);
 auto dot=[&](auto&x,auto&y){double v=0;for(int i=1;i<M;i++)v+=x[i]*y[i];return v;};
 auto product=[&](auto &in,auto &out){
    for(int i=1;i<M;i++){double v=0;for(int j:A[i].nb)v+=in[j];out[i]=A[i].diag*in[i]-H*v;}
 };
 auto solve=[&](){
    for(int i=1;i<M;i++)b[i]=A[i].b;
    for(auto [k,j]:links)b[k]+=W*T[j];
    product(t,q);
    for(int i=1;i<M;i++)r[i]=b[i]-q[i];
    double prev=0;
    int iter=0;
    for(;iter<1200;iter++){
       if(iter%8==0 && dot(r,r)<1.e-11)break;
       // IC(0) forward and backward substitutions on the 7-point stencil
       for(int i=1;i<M;i++){
          double v=0;for(int j:A[i].nb)if(j<i)v+=h[j];
          h[i]=(r[i]+H*v)*A[i].inv;
       }
       for(int i=M-1;i>0;i--){
          double v=0;for(int j:A[i].nb)if(j>i)v+=h[j];
          h[i]+=H*v*A[i].inv;
       }
       double hh=dot(r,h),beta=iter==0?0:hh/prev;
       for(int i=1;i<M;i++)p[i]=h[i]+beta*p[i];
       product(p,q);
       double alpha=hh/dot(p,q);
       for(int i=1;i<M;i++){t[i]+=alpha*p[i];r[i]-=alpha*q[i];}
       prev=hh;
    }
    a.solidErr=sqrt(dot(r,r));
    for(int i=1;i<M;i++)T[map[i]]=t[i];
    a.Tmax=*max_element(t.begin(),t.end());
    return iter;
 };
 // Project interpolated face velocities onto a locally conservative flux field.
 vector<Fluid> F(N);
 vector<float> pot(N),div(N);
 for(int z=0;z<Z;z++)for(int y=0;y<Y;y++)for(int x=0;x<X;x++){
   int i=a.idx(x,y,z);if(a.s[i])continue;
   double sum=0;int degree=0;
   for(int d=0;d<6;d++){
     if((d==2&&!y)||(d==3&&y==Y-1)||(d==4&&!z)||(d==5&&z==Z-1))continue;
     int j=i+off[d];
     if(d==0&&!x)j+=X;
     if(d==1&&x==X-1)j-=X;
     if(a.s[j])continue;
     auto velocity=[&](Vec v){return d<2?v.x:(d<4?v.y:v.z);};
     sum+=(d%2?1:-1)*.5*(velocity(a.u[i])+velocity(a.u[j]));
     F[i].w[d]=1;degree++;
   }
   div[i]=sum;F[i].inv=1.f/degree;
 }
 for(int l=0;l<75*R;l++)for(int parity=0;parity<2;parity++)
 for(int z=0;z<Z;z++)for(int y=0;y<Y;y++)for(int x=(z+y+parity)%2;x<X;x+=2){
   int i=a.idx(x,y,z);if(a.s[i])continue;
   const auto &f=F[i];float sum=-div[i];
   sum+=f.w[0]*pot[x?i-1:i+X-1]+f.w[1]*pot[x==X-1?i-X+1:i+1];
   if(y)sum+=f.w[2]*pot[i-X];
   if(y+1<Y)sum+=f.w[3]*pot[i+X];
   if(z)sum+=f.w[4]*pot[i-L];
   if(z+1<Z)sum+=f.w[5]*pot[i+L];
   pot[i]+=1.86f*(sum*f.inv-pot[i]);
 }
 vector<double> outflow(N);
 for(int z=0;z<Z;z++)for(int y=0;y<Y;y++)for(int x=0;x<X;x++){
   int i=a.idx(x,y,z);if(a.s[i])continue;
   double sum=0;auto &f=F[i];
   for(int d=0;d<6;d++){
     if(!f.w[d]){
        if(d==2&&!y){if(plate(x,z)){sum+=W;f.w[d]=W;}}
        else if(!((d==3&&y==Y-1)||(d==4&&!z)||(d==5&&z==Z-1))){sum+=W;f.w[d]=W;}
        continue;
     }
     int j=i+off[d];bool end=(d==0&&!x)||(d==1&&x==X-1);
     if(end)j+=d==0?X:-X;
     auto velocity=[&](Vec v){return d<2?v.x:(d<4?v.y:v.z);};
     double u=(d%2?1:-1)*.5*(velocity(a.u[i])+velocity(a.u[j]))+pot[i]-pot[j];
     double cond=end?0:(kair+rho0*cp*(a.eddy[i]+a.eddy[j])*.5/.85)*a.dx;
     double coef=cond+max(0.,-C*u);
     if(end)outflow[i]=max(0.,C*u);
     f.w[d]=end?0:coef;sum+=coef;
   }
   f.inv=1/sum;
 }
 // Upwind relaxation with the streamwise direction innermost.
 auto air=[&](int sweeps){
   for(int l=0;l<sweeps;l++){
    for(int zz=0;zz<Z;zz++)for(int yy=0;yy<Y;yy++){
       int z=l%2?Z-zz-1:zz,y=(l/2)%2?Y-yy-1:yy;
       int i=a.idx(0,y,z);
       for(int x=0;x<X;x++,i++)if(!a.s[i]){
          const Fluid &f=F[i];auto w=f.w;
          float val=(x?w[0]*T[i-1]:0)+(x<X-1?w[1]*T[i+1]:0);
          val+=w[2]*T[y?i-X:baseId(x,B-1,z)]+(y<Y-1?w[3]*T[i+X]:0);
          val+=(z?w[4]*T[i-L]:0)+(z<Z-1?w[5]*T[i+L]:0);
          T[i]=val*f.inv;
       }
    }
   }
 };
 double last=0;
 for(int iter=0;iter<32;iter++){
   int it=solve();air(iter==0?55:20);
   double solid=0,out=0,m=0;
   for(auto [k,j]:links)solid+=W*(t[k]-T[j]);
   for(int i=0;i<N;i++)if(outflow[i]){out+=outflow[i]*T[i];m+=outflow[i];}
   a.Tout=out/m;a.balance=out/a.Q-1;
   printf("heat %d CG %d rise %.4f outlet %.4f solid %.4f out %.4f W\n",iter,it,a.Tmax,a.Tout,solid,out);fflush(stdout);
   if(abs(a.Tmax-last)<.008 && abs(solid-a.Q)<.04 && iter>2){
      air(R==4?520:120);out=0;
      for(int i=0;i<N;i++)out+=outflow[i]*T[i];
      a.Tout=out/m;a.balance=out/a.Q-1;
      break;
   }
   last=a.Tmax;
   // Scale the iterate toward power balance. This accelerates the slowly
   // converging uniform-temperature mode without altering the fixed point.
   if(iter<9){
      double scale=clamp(1+.82*(a.Q/solid-1.),.6,2.8);
      for(auto &v:t)v*=scale;
      for(auto &v:T)v*=scale;
   }
 }
}
