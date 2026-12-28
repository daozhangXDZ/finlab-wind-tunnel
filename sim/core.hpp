#pragma once
#include <cmath>
#include <vector>
#include <string>
#include <cstdio>
#include <cstdlib>
#include <algorithm>
#include <stdexcept>
#include <chrono>
#include <fstream>
using namespace std;
const double rho0=1.184, cp=1006, kair=0.0262, kal=205, nu0=1.56e-5;
struct Vec { float x,y,z,p; };
struct Stats{float sq,eddy;};
struct Grid{
 int r,nx,ny,nz,n,base,pitch; string mode;
 double U,dx,dp,massErr,stationarity,umax,tiMean,tiMax,Tmax,Tout,balance,Q,Ta,solidErr,duration;
 int steps,samples;
 vector<unsigned char> s;
 vector<Vec> u,instant;
 vector<float> ti,eddy,temp;
 int idx(int x,int y,int z) const {return x+nx*(y+ny*z);}
 Grid(int res,string type,int pitch_,double speed):r(res),nx(144*r),ny(28*r),nz(48*r),n(nx*ny*nz),base(4*r),pitch(pitch_),mode(type),U(speed),dx(0.001/r),Q(100),Ta(25),s(n),u(n),instant(n),ti(n),eddy(n),temp(n+nx*base*nz){
  for(int z=0;z<nz;z++) for(int y=0;y<24*r;y++)for(int x=32*r;x<96*r;x++){
    double X=(x+.5)/r-32,Z=(z+.5)/r;
    int row=int(X/16);
    double zdist=abs(remainder(Z-.5*pitch,pitch));
    bool on=zdist<0.5;
    if(mode=="offset") on=fmod(X,16)<14 && abs(remainder(Z-.5*pitch*(1-row%2),pitch))<.5;
    if(mode=="pin") on=abs(remainder(X-4,8))<1.5 && zdist<1.5;
    if(mode=="empty")on=false;
    s[idx(x,y,z)]=on;
  }
 }
};
void flow(Grid&);
void thermal(Grid&);
