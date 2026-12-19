#include "Arduino.h"
#include "Wire.h"
#include <map>
#include <sstream>
#include <fstream>
#include <iostream>
unsigned long simMs = 0;
Printer Serial; TwoWire Wire;
#include "BLE.h"
BLEClass BLE;
struct V3 { float x,y,z; };
// timeline: list of segments
struct Seg { unsigned long start, dur; std::function<V3(double)> f; std::string name; };
std::vector<Seg> tl;
unsigned long tlEnd = 0;
void addSeg(const std::string& n, unsigned long dur, std::function<V3(double)> f){ tl.push_back({tlEnd,dur,f,n}); tlEnd+=dur; }
std::map<std::string,std::vector<std::pair<double,V3>>> recs;
std::vector<unsigned long> pressAt; std::vector<unsigned long> pressLen;
int digitalRead(int p){ for(size_t i=0;i<pressAt.size();i++) if(simMs>=pressAt[i] && simMs<pressAt[i]+pressLen[i]) return 0; return 1; }
void digitalWrite(int, int){}
V3 cur{0,0,1};
std::string curSeg;
void simSample(int16_t out[3]){
  V3 a{-0.9f,0.1f,0.3f};
  for(auto&s:tl) if(simMs>=s.start && simMs<s.start+s.dur){ a=s.f((simMs-s.start)/1000.0); curSeg=s.name; break; }
  // palm-side data; firmware flips y,z for WATCH_SIDE, so un-flip
  float noise = 0.004f;
  a.x += noise*((rand()%200)-100)/100.0; a.y += noise*((rand()%200)-100)/100.0; a.z += noise*((rand()%200)-100)/100.0;
  out[0]=(int16_t)(a.x*16384); out[1]=(int16_t)(-a.y*16384); out[2]=(int16_t)(-a.z*16384);
}
std::string lastScr;
bool quiet=false;
void onDisplay(const std::string& s){ if(s!=lastScr && !quiet){ printf("%7.1fs  [%s] SCREEN: %s\n", simMs/1000.0, curSeg.c_str(), s.c_str()); } lastScr=s; }
std::vector<std::string> notes;
void onNotify(const std::string& s){ notes.push_back(s); if(!quiet) printf("%7.1fs  [%s] BLE: %s\n", simMs/1000.0, curSeg.c_str(), s.c_str()); }
#include "sketch.cpp"
void cmd(const char* c){ cmdChr.st->val=c; cmdChr.st->onW(cmdChr, BLEConnInfo()); }
std::function<V3(double)> recF(const std::string& f){ auto& r=recs[f]; return [&r](double t){ size_t i=0; while(i+1<r.size() && r[i+1].first-r[0].first<=t) i++; return r[i].second; }; }
double recDur(const std::string& f){ auto&r=recs[f]; return r.back().first-r.front().first; }
V3 first(const std::string& f){ return recs[f].front().second; }
V3 lastv(const std::string& f){ return recs[f].back().second; }
V3 norm(V3 v){ float m=sqrt(v.x*v.x+v.y*v.y+v.z*v.z); return {v.x/m,v.y/m,v.z/m}; }
// fidget: move between random poses, hold each a few s, ending at pose 'end'
void addFidget(const std::string& name, double secs, V3 end, int seed){
  srand(seed); std::vector<std::pair<double,V3>> kp; double t=0; V3 p=norm({-0.9f,0.2f,0.3f});
  while(t<secs-6){ kp.push_back({t,p}); double hold=2+rand()%4; kp.push_back({t+hold,p}); t+=hold+0.8+ (rand()%10)/10.0; p=norm({(rand()%200-100)/100.f,(rand()%200-100)/100.f,(rand()%200-100)/100.f}); }
  kp.push_back({t,p}); kp.push_back({secs-4,end}); kp.push_back({secs,end});
  addSeg(name,(unsigned long)(secs*1000),[kp](double tt){ for(size_t i=0;i+1<kp.size();i++) if(tt>=kp[i].first && tt<=kp[i+1].first){ double u=(tt-kp[i].first)/std::max(1e-6,kp[i+1].first-kp[i].first); V3 a=kp[i].second,b=kp[i+1].second; return norm({(float)(a.x+(b.x-a.x)*u),(float)(a.y+(b.y-a.y)*u),(float)(a.z+(b.z-a.z)*u)}); } return kp.back().second; });
}
void addStill(const std::string& n,double secs,V3 p){ addSeg(n,(unsigned long)(secs*1000),[p](double){return p;}); }
void addRec(const std::string& f){ addSeg(f,(unsigned long)(recDur(f)*1000),recF(f)); }
void load(){
  std::ifstream in(getenv("REC_CSV") ? getenv("REC_CSV") : "data/all_recordings.csv"); std::string line; std::getline(in,line);
  while(std::getline(in,line)){ std::vector<std::string> c; std::stringstream ss(line); std::string x; while(std::getline(ss,x,',')) c.push_back(x); c.resize(19);
    std::string ax=c[2].size()?c[2]:c[8], ay=c[3].size()?c[3]:c[9], az=c[4].size()?c[4]:c[10]; if(ax.empty()||ay.empty()||az.empty()) continue;
    recs[c[0]].push_back({atof(c[1].c_str()),{(float)atof(ax.c_str()),(float)atof(ay.c_str()),(float)atof(az.c_str())}}); }
}
int main(int argc,char**argv){
  load();
  std::string sc = argc>1?argv[1]:"workout";
  if(sc=="manual"){ // v17-style: tap at start of each recording, report DONE reps, mode given
    quiet=true;
    for(int i=2;i+1<argc;i+=2){ std::string f=argv[i]; int m=atoi(argv[i+1]); quiet=true;
      tl.clear(); tlEnd=0; simMs=0; pressAt.clear(); pressLen.clear(); notes.clear();
      wPhase=W_OFF; counting=false; mode=m;
      static bool did=false; if(!did){ setup(); did=true; }
      mode=m;
      addStill("pre",1.0,first(f)); addRec(f); addStill("post",12,lastv(f));
      pressAt.push_back(1000); pressLen.push_back(100);
      while(simMs<tlEnd) loop();
      int reps=-1; for(auto&n:notes) if(n.rfind("DONE",0)==0){ reps=atoi(n.substr(n.find(',',n.find(',',n.find(',')+1)+1)+1).c_str()); }
      printf("%s mode %s -> %d\n", f.c_str(), MODE_NAMES[m], reps);
    }
    return 0;
  }
  if(sc=="single"){ std::string f=argv[2]; int m=atoi(argv[3]); quiet=!getenv("V"); setup();
    addStill("walk-in",2,norm({-0.9f,0.2f,0.3f})); addFidget("fidget",30,first(f),atoi(argv[4])); addRec(f); addStill("post",12,lastv(f));
    char e[64]; snprintf(e,64,"E,0,%c,1,60,8,",MODE_CODES[m]);
    bool sent=false; while(simMs<tlEnd){ if(!sent&&simMs>500){sent=true; cmd("P,1,s1"); cmd(e); cmd("N,0,x"); cmd("G");} loop(); if(getenv("DBG") && simMs%250<25) printf("   dbg %.2f [%s] c%d s%d reps%d rej%d far%.2f segFar%.2f lo%.2f hi%.2f still%lu sm %.2f %.2f %.2f rest %.2f %.2f %.2f\n",simMs/1000.0,curSeg.c_str(),counting,settled,reps,rejected,farthest,segFar,lo,hi,millis()-stillSince,sm[0],sm[1],sm[2],rest[0],rest[1],rest[2]); }
    int reps=-1, rej=0; for(auto&n:notes) if(n.rfind("DONE",0)==0){ reps=atoi(n.substr(n.find(',',n.find(',',n.find(',')+1)+1)+1).c_str()); }
    printf("%d\n",reps); return 0; }
  if(sc=="idle"){ int m=atoi(argv[2]); quiet=!getenv("V"); setup();
    for(int k=0;k<20;k++) addFidget("fid",60,norm({(float)((k*37)%7-3),(float)((k*13)%5-2),1.f}),100+k+m*50);
    char e[64]; snprintf(e,64,"E,0,%c,20,30,8,",MODE_CODES[m]);
    bool sent=false; while(simMs<tlEnd){ if(!sent&&simMs>500){sent=true; cmd("P,1,s1"); cmd(e); cmd("N,0,x"); cmd("G");} loop(); }
    int d=0, r=0; for(auto&n:notes){ if(n.rfind("DONE",0)==0) d++; if(n.rfind("REPS",0)==0) r++; }
    printf("mode %s: 20 min of fidgeting -> %d false sets, %d stray reps\n",MODE_NAMES[m],d,r); return 0; }
  setup();
  std::string c1="bicep_curl_20261215_173657.csv", c2="v10_curl_mode_20261216_120455.csv", p1="shoulder_press_20261215_174652.csv", p2="v61_press_20261215_183651.csv", r1="lateral_raise_20261215_175332.csv";
  addStill("walk-in",3,norm({-0.9f,0.2f,0.3f}));
  addFidget("setup-fidget",12,first(c1),1);
  addRec(c1);
  addFidget("rest1",70,first(c2),2);
  addRec(c2);
  addFidget("rest2",95,first(p1),3);
  addRec(p1);
  addFidget("rest3",80,first(p2),4);
  addRec(p2);
  addFidget("rest4",95,first(r1),5);
  addRec(r1);
  addFidget("rest5",50,{-0.9f,0.2f,0.3f},6);
  addStill("by-hand set",40,{-0.9f,0.2f,0.3f});
  unsigned long tapByHand = tlEnd-5000;
  addStill("after",30,{-0.9f,0.2f,0.3f});
  pressAt.push_back(tapByHand); pressLen.push_back(100);
  pressAt.push_back(tlEnd-3000); pressLen.push_back(100); // tap on DONE -> normal
  // phone sends plan at 0.5 s
  bool sent=false;
  while(simMs<tlEnd){
    if(!sent && simMs>500){ sent=true; for(const char* c: {"P,4,wk01","E,0,C,2,60,8,30","N,0,DB Curl","E,1,P,2,90,8,50","N,1,Seated DB Shoulder Pr","E,2,R,1,90,12,20","N,2,DB Lateral Raise","E,3,H,1,60,12,","N,3,Cable Fly","G"}) cmd(c); }
    if(simMs>=tapByHand-3000 && simMs<tapByHand-2980){ cmd("L"); }
    loop();
    if(getenv("DBG") && curSeg==getenv("DBG") && simMs%500<25) printf("   dbg %.1f c%d s%d reps%d rej%d far%.2f segFar%.2f lo%.2f hi%.2f still%lu hd%d\n",simMs/1000.0,counting,settled,reps,rejected,farthest,segFar,lo,hi,millis()-stillSince,haveDir);
  }
  printf("timeline end %.1fs\n", tlEnd/1000.0);
}
