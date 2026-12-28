#include <iomanip>
#include <cstdint>
void writeFields(Grid&a,string out){
 string key=out.substr(out.find_last_of('/')+1);
 string base="public/data/"+key;
 ofstream f(base+".bin.partial",ios::binary);
 auto pack=[](double v){if(!isfinite(v)||abs(v)>32766.)throw runtime_error("field out of range: "+to_string(v));return (int16_t)round(v);};
 // Air and fin cells, 18 bytes/cell. Base temperatures follow.
 for(int i=0;i<a.n;i++){
    auto u=a.u[i],v=a.instant[i];
    int16_t data[]={pack(u.x*1024),pack(u.y*1024),pack(u.z*1024),pack(a.ti[i]*8192),
                   pack(v.x*1024),pack(v.y*1024),pack(v.z*1024),pack(u.p*64),pack(a.temp[i]*100)};
    f.write((char*)data,sizeof(data));
 }
 for(size_t i=a.n;i<a.temp.size();i++){auto val=pack(a.temp[i]*100);f.write((char*)&val,2);}
 if(!f.good())throw runtime_error("write failed");f.close();
 ofstream o(base+".json.partial");o<<setprecision(8);
 o<<"{\"id\":\""<<key<<"\",\"mode\":\""<<a.mode<<"\",\"pitch\":"<<a.pitch
  <<",\"speed\":"<<a.U<<",\"res\":"<<a.r<<",\"steps\":"<<a.steps<<",\"samples\":"<<a.samples
  <<",\"cells\":"<<a.n<<",\"duration\":"<<a.duration<<",\"dp\":"<<a.dp<<",\"rise\":"<<a.Tmax
  <<",\"out\":"<<a.Tout<<",\"massErr\":"<<a.massErr<<",\"energyErr\":"<<a.balance
  <<",\"drift\":"<<a.stationarity<<",\"vmax\":"<<a.umax<<",\"tiMax\":"<<a.tiMax<<",\"tiMean\":"<<a.tiMean<<",\"cgResidual\":"<<a.solidErr<<"}\n";
 o.close();
 if(!o||!f || rename((base+".bin.partial").c_str(),(base+".bin").c_str()) ||
    rename((base+".json.partial").c_str(),(base+".json").c_str()))throw runtime_error("cannot publish field");
 printf("residual Q %f, energy error %.4f %%\n",a.solidErr,a.balance*100);
}
