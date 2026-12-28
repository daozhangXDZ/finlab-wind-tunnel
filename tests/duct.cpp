#include "../sim/core.hpp"
#include <numbers>
// Parallel, fully developed rectangular duct. The exact mean response
// follows by expanding 1 in a double sine series and solving -laplacian u=G/mu.
int main(){
 constexpr double pi=std::numbers::pi, height=.006, width=.008,U=.1;
 double response=0;
 for(double m=1;m<801;m+=2)for(double n=1;n<801;n+=2){
    response+=64/(pow(pi,6)*m*m*n*n*(m*m/(height*height)+n*n/(width*width)));
 }
 const double exact=U*nu0*rho0/response;
 for(int r:{2,4,8}){
    Grid a(1,"empty",4,U);
    a.r=r;a.dx=.001/r;a.nx=8;a.ny=6*r;a.nz=8*r;a.n=a.nx*a.ny*a.nz;
    flow(a);
    double gradient=a.dp/(a.nx*a.dx);
    printf("DUCT  dx %.3f mm, G %.7f Pa/m, exact %.7f Pa/m, error %+.4f %%\n",a.dx*1.e3,gradient,exact,(gradient/exact-1)*100);fflush(stdout);
 }
}
