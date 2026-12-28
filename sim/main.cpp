#include "core.hpp"
#include "export.hpp"
int main(int argc,char **argv) try {
 if(argc!=6){fprintf(stderr,"usage: finlab plate|offset|pin pitch U cellsPerMM outPrefix\n");return 1;}
 const int r=stoi(argv[4]),pitch=stoi(argv[2]);
 const double speed=stod(argv[3]);
 const string mode=argv[1],out=argv[5];
 bool ok=(mode=="plate"&&(pitch==3||pitch==4||pitch==6||pitch==8))||
         (mode=="offset"&&(pitch==4||pitch==6))||(mode=="pin"&&pitch==6);
 if(!ok||(r!=2&&r!=4)||!(speed==1||speed==2||speed==3))throw invalid_argument("unsupported case");
 Grid a(r,mode,pitch,speed);
 auto t=chrono::steady_clock::now();
 // Optional native intermediate for changing only the heat solver.
 auto raw=[&](auto io){
    io(a.u.data(),a.n*sizeof(Vec));io(a.instant.data(),a.n*sizeof(Vec));
    io(a.ti.data(),a.n*sizeof(float));io(a.eddy.data(),a.n*sizeof(float));
    for(double* p:{&a.dp,&a.massErr,&a.stationarity,&a.umax,&a.tiMean,&a.duration})io(p,sizeof(double));
    io(&a.steps,sizeof(int));io(&a.samples,sizeof(int));
 };
 if(!getenv("REUSE")){
    flow(a);
    ofstream f(out+".raw",ios::binary);
    raw([&](void* p,size_t n){f.write(static_cast<char*>(p),n);});
    f.close();
    if(!f)throw runtime_error("cannot write raw field");
 }else{
    ifstream f(out+".raw",ios::binary);
    raw([&](void* p,size_t n){f.read(static_cast<char*>(p),n);});
    if(!f||f.peek()!=EOF)throw runtime_error("wrong or missing raw field");
 }
 a.tiMax=*max_element(a.ti.begin(),a.ti.end());
 thermal(a);writeFields(a,out);
 printf("done %.2fs\n",chrono::duration<double>(chrono::steady_clock::now()-t).count());
} catch(const exception& e){fprintf(stderr,"%s\n",e.what());return 2;}
