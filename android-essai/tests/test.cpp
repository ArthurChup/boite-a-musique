#include "../app/src/main/cpp/engine.h"
#include <chrono>
#include <cstdio>
#include <memory>
#include <cstdlib>
#include <new>
using namespace ruthi;
static bool noAlloc=false; static int allocs=0;
void* operator new(size_t n){ if(noAlloc) allocs++; return malloc(n); }
void operator delete(void* p) noexcept { free(p); } void operator delete(void* p,size_t) noexcept { free(p); }
static int bad=0; 
#define OK(c,...) do{ bool k=(c); if(!k) bad++; printf("%s ",k?"ok  ":"FAUX"); printf(__VA_ARGS__); puts(""); }while(0)
static float pitch(std::vector<float>&m,float sr,float f){ // autocorrélation interpolée autour de la période attendue
  int n=16384,o=9600; double best=-1e9; float bl=0; auto c=[&](int l){double s=0;for(int i=0;i<n;i++)s+=m[o+i]*m[o+i+l];return s;};
  for(int l=sr/f*.94;l<=sr/f*1.06+1;l++){double v=c(l); if(v>best){best=v;bl=l;}} double a=c(bl-1),b=c(bl),d=c(bl+1); return sr/(bl+(a-d)/(2*(a-2*b+d))); }
int main(){ const float sr=48000; std::vector<float> o(48000*2*2), m(48000*2);
  auto run=[&](Engine&e,int fr){ noAlloc=true; for(int i=0;i<fr;i+=96) e.render(&o[2*i],std::min(96,fr-i)); noAlloc=false; for(int i=0;i<fr;i++) m[i]=o[2*i]; };
  const char* nm[]={"omni","harpe","moog","rhodes"};
  for(int s=0;s<4;s++) for(int n:{48,60,72,84}){ auto e=std::make_unique<Engine>(sr); e->send({Cmd::PARAM,REVERB,0}); e->send({Cmd::SOUND,s,0}); e->send({Cmd::ON,n,.8f}); run(*e,48000);
    float f=midiHz(n), sub=(s==0||s==2)?f/2:f, p=pitch(m,sr,sub), cents=1200*log2f(p/sub), pk=0; for(int i=0;i<48000;i++){pk=std::max(pk,fabsf(m[i])); if(!std::isfinite(m[i])) pk=99;}
    OK(fabsf(cents)<6&&pk>.03&&pk<=1,"%-6s note %d : %+.1f centièmes, crête %.2f",nm[s],n,cents,pk); }
  for(int s=0;s<4;s++){ auto e=std::make_unique<Engine>(sr); e->send({Cmd::PARAM,REVERB,0}); e->send({Cmd::SOUND,s,0}); e->send({Cmd::ON,60,.8f}); run(*e,24000); e->send({Cmd::OFF,60,0}); for(int i=0;i<4;i++) run(*e,96000); OK(e->activeVoices==0,"%s : la note s'éteint",nm[s]); }
  { Engine* e=new Engine(sr); e->send({Cmd::RHYTHM,1,0}); e->send({Cmd::PARAM,RESO,1}); e->send({Cmd::PARAM,VOLUME,1}); for(int i=0;i<80;i++) e->send({Cmd::ON,40+i%40,1}); float pk=0,j=0; for(int k=0;k<10;k++){ run(*e,96000); for(float x:o) if(!std::isfinite(x)) pk=99; else pk=std::max(pk,fabsf(x)); } OK(pk<=1.0001f&&e->activeVoices<=MAX_VOICES,"cas extrême borné : crête %.3f",pk); (void)j; delete e; }
  { Engine* e=new Engine(sr); e->loop.state=Loop::REC; std::vector<float> in(4800,.5f); for(int i=0;i<10;i++) e->capture(in.data(),4800); e->loop.state=Loop::PLAY; run(*e,96000); float a=0; for(int i=60000;i<80000;i++) a=std::max(a,fabsf(m[i])); OK(e->loop.len==48000&&a>.1f,"boucle micro relue en continu (%.2f)",a); delete e; }
  OK(allocs==0,"aucune allocation pendant le rendu (%d)",allocs);
  for(int nl:{0,24,48,128}){ Engine* e=new Engine(sr); e->send({Cmd::RHYTHM,1,0}); e->send({Cmd::LOAD,nl,0}); auto t=std::chrono::steady_clock::now(); run(*e,96000); double d=std::chrono::duration<double>(std::chrono::steady_clock::now()-t).count(); printf("     charge %d voix Moog : %.1f %% d'un cœur (ordinateur)\n",nl,d/2*100); delete e; }
  return bad; }
