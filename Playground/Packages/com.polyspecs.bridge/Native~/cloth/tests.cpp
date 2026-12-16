#include "solver.hpp"
#include <algorithm>
#include <cmath>
#include <cstdio>
#include <cstdlib>
#include <limits>
#include <vector>

using namespace ps::cloth;
namespace {
using Packet=std::vector<float>;
constexpr unsigned width=5,n=width*width,components=6*n;
constexpr float none=std::numeric_limits<float>::max();
constexpr float tiny=1.e-5f;
#define REQUIRE(test) do{if(!(test)){std::fprintf(stderr,"line %d failed: %s\n",__LINE__,#test);std::abort();}}while(false)
void add(Packet& p,std::initializer_list<float> data){p.insert(p.end(),data);}
void matrix(Packet& p,float x=0){
    add(p,{1,0,0,x,0,1,0,0,0,0,1,0});
}
void paint(Packet& data,bool pinned=false,bool select=false,bool virtualPoints=false){
    add(data,{select?float(n):0,virtualPoints?1.f:0,virtualPoints?1.f:0,0});
    for(unsigned i=0;i<n;i++)add(data,{pinned||i<width?0.f:.28f,none});
    if(select)for(unsigned i=0;i<n;i++)data.push_back(float(i));
    if(virtualPoints)add(data,{.25f,.25f,.5f,0,1,float(width),0});
}
Packet sheet(float id=1,bool rig=false,float z=0){
    Packet data{1,id,float(n),float((width-1)*(width-1)*2),rig?1.f:0};
    for(unsigned i=0;i<n;i++){
        add(data,{.1f*float(i%width),-.1f*float(i/width),z,0,0,1});
        if(rig)add(data,{0,1,0,0,0,0,0,0});
    }
    for(unsigned y=0;y<width-1;y++)for(unsigned x=0;x<width-1;x++){
        const float a=float(x+y*width);
        add(data,{a,a+width,a+1,a+1,a+width,a+width+1});
    }
    if(rig)matrix(data);
    paint(data);
    return data;
}
Packet configure(float id=1,bool lock=false,bool select=false,bool weights=false){
    Packet data{2,id};paint(data,lock,select,weights);return data;
}
Packet simulation(float count=1,float dt=.02f,float distance=0){
    return {3,count,dt,0,-9.81f,0,distance,distance>0?1.f:0};
}
void body(Packet& p,float id,float wind=0,float flags=1,float blend=1,const Packet& shapes={0,0}){
    add(p,{id,flags,120,60,.85f,.35f,.18f,.25f,0, .7f,.5f,0,.01f,.4f,blend,
           0,0,0, 0,0,0,1, 0,0,wind, 0,0,0});
    p.insert(p.end(),shapes.begin(),shapes.end());
}
Packet step(float id=1,float wind=12){
    Packet p=simulation();body(p,id,wind);return p;
}
struct Scene{
    World world;
    Packet out=Packet(2*components,-1);
    int run(const Packet& p,unsigned space=2*components){
        return world.execute({reinterpret_cast<const uint8_t*>(p.data()),p.size()*4},
            {reinterpret_cast<uint8_t*>(out.data()),space*4});
    }
    void checkNormals(unsigned offset=0){
        for(unsigned i=offset+3*n;i<offset+6*n;i+=3){
            float mag=0;
            for(unsigned axis=0;axis<3;axis++)mag+=out[i+axis]*out[i+axis];
            REQUIRE(std::abs(1-mag)<.0001f);
        }
    }
};
void packets(){
    Scene s;
    REQUIRE(s.run({})==-1);
    REQUIRE(s.run({4,1})==-2);
    REQUIRE(s.run({5,0})==-1);
    auto valid=sheet();
    // Partial load, inconsistent weights or a degenerate face must leave
    // the handle free for a real import.
    for(size_t i=1;i<valid.size();i++)REQUIRE(s.run(Packet(valid.begin(),valid.begin()+i))<0);
    auto bad=valid;bad[5+n*6]=bad[5+n*6+1];REQUIRE(s.run(bad)==-4);
    bad=sheet(1,true);bad[5+7]=.25f;REQUIRE(s.run(bad)==-4);
    bad=valid;bad[2]=16385;REQUIRE(s.run(bad)==-4);
    bad=valid;bad.back()=std::numeric_limits<float>::infinity();REQUIRE(s.run(bad)==-4);
    REQUIRE(s.run(valid)==0);
    REQUIRE(s.run(valid)==-1);
    REQUIRE(s.run(step(),components-1)==-5);
    REQUIRE(s.out[0]==-1);
    REQUIRE(s.run(step(2))==-2);
    bad=step();bad[2]=-.01f;REQUIRE(s.run(bad)==-1);
    bad=step();bad.push_back(1);REQUIRE(s.run(bad)==-1);
    bad=configure(1,false,true,true);bad.back()=4;REQUIRE(s.run(bad)==-1);
    bad=configure(1,false,true);bad.back()=0;REQUIRE(s.run(bad)==-1);
    bad=simulation();body(bad,1,0,1,1,{1,1,0,0,0,.1f,0,1});REQUIRE(s.run(bad)==-1);
    REQUIRE(s.run(step())==components);
    s.checkNormals();
    REQUIRE(s.run({4,1})==0);
    REQUIRE(s.run({4,1})==-2);
    REQUIRE(s.run(sheet())==0);
    REQUIRE(s.run({5})==0);
    REQUIRE(s.run(simulation(0))==0);
}
void simulate(){
    Scene s,twin;
    for(Scene* scene:{&s,&twin}){
        REQUIRE(scene->run(sheet())==0);
        REQUIRE(scene->run(configure(1,false,true,true))==0);
    }
    for(int i=0;i<120;i++){
        const float z=.09f+.035f*std::sin(.09f*float(i));
        Packet p=simulation();
        // Two linked spheres sweep through the wind-driven sheet. Shrink
        // to one, remove it, then add a capsule of different thickness.
        Packet shape{2,1,.1f,-.24f,z,.045f,.3f,-.24f,z,.05f,0,1};
        if(i>=40&&i<60)shape={1,0,.21f,-.28f,z,.045f};
        if(i>=60&&i<80)shape={0,0};
        if(i>=80)shape[5]=.035f;
        body(p,1,12,7,1,shape);
        REQUIRE(s.run(p)==components);
        REQUIRE(twin.run(p)==components);
        REQUIRE(s.out==twin.out);
        s.checkNormals();
        for(unsigned k=0;k<n;k++){
            const float x=s.out[3*k]-.1f*float(k%width),y=s.out[3*k+1]+.1f*float(k/width),v=s.out[3*k+2];
            REQUIRE(std::sqrt(x*x+y*y+v*v)<(k<width?tiny:.281f));
        }
    }
    REQUIRE(s.out[3*n-1]>.03f);
    // A too-small readback buffer must not integrate an extra step.
    REQUIRE(s.run(step(),components-1)==-5);
    REQUIRE(s.run(step())==components);
    REQUIRE(twin.run(step())==components);
    REQUIRE(s.out==twin.out);
    REQUIRE(s.run(configure(1,true))==0);
    for(int i=0;i<4;i++)REQUIRE(s.run(step())==components);
    REQUIRE(std::abs(s.out[3*n-1])<tiny);
    REQUIRE(s.run(configure())==0);
    REQUIRE(s.run(step())==components);
    REQUIRE(s.out[3*n-1]>tiny);
}
void rigs(){
    Scene s;
    REQUIRE(s.run(sheet(1,true))==0);
    REQUIRE(s.run(sheet(2,false,.01f))==0);
    // Non-member ids, duplicate entries, invalid matrices and zero delta
    // cannot advance prior valid entries.
    Packet data=simulation(2);
    body(data,1);matrix(data);body(data,1);matrix(data);
    REQUIRE(s.run(data)==-1);
    data=simulation();body(data,1);matrix(data);
    data.back()=std::numeric_limits<float>::quiet_NaN();
    REQUIRE(s.run(data)==-1);
    data=simulation(2,0);
    body(data,1,0,32,0);matrix(data,.163f);body(data,2,0,32,0);
    REQUIRE(s.run(data)==2*components);
    REQUIRE(std::abs(s.out[0]-.163f)<tiny);
    REQUIRE(std::abs(s.out[components+2]-.01f)<tiny);
    REQUIRE(s.run(configure(1,false,true))==0);
    REQUIRE(s.run(configure(2,false,true))==0);
    for(int i=0;i<45;i++){
        const float x=.04f*std::sin(.09f*float(i));
        data=simulation(2,.02f,.035f);
        body(data,2);
        body(data,1);matrix(data,x);
        REQUIRE(s.run(data)==2*components);
        REQUIRE(std::abs(s.out[components]-x)<tiny);
        s.checkNormals();
        s.checkNormals(components);
    }
    REQUIRE(s.run({4,1})==0);
    REQUIRE(s.run(step(2))==components);
    REQUIRE(s.run({5})==0);
}
void selfCollision(){
    // Two sections on opposite bones. The second bone compresses the
    // clearance below the requested separation. Empty selection means
    // no self contacts, unlike the inter-garment broad phase.
    Scene unmarked,full;
    Packet data{1,1,float(n*2),float(4*(width-1)*(width-1)),2};
    for(unsigned b=0;b<2;b++)for(unsigned i=0;i<n;i++)
        add(data,{.1f*float(i%width),-.1f*float(i/width),.09f*b,0,0,1,float(b),1,0,0,0,0,0,0});
    for(unsigned b=0;b<2;b++)for(unsigned y=0;y<width-1;y++)for(unsigned x=0;x<width-1;x++){
        const float a=float(b*n+x+y*width);
        add(data,{a,a+width,a+1,a+1,a+width,a+width+1});
    }
    matrix(data);matrix(data);
    const auto config=data.size();
    add(data,{0,0,0,0});
    for(unsigned i=0;i<2*n;i++)add(data,{i%n<width?0.f:.18f,none});
    REQUIRE(unmarked.run(data)==0);
    data[config]=float(2*n);
    for(unsigned i=0;i<2*n;i++)data.push_back(float(i));
    REQUIRE(full.run(data)==0);
    float minFree=1,minSelected=1;
    for(int i=0;i<70;i++){
        Packet frame=simulation();
        const auto header=frame.size();
        body(frame,1);
        frame[header+12]=.055f;
        frame[header+13]=.78f;
        matrix(frame);matrix(frame);
        frame.back()=-.08f*std::min(1.f,i/40.f);
        REQUIRE(unmarked.run(frame)==2*components);
        REQUIRE(full.run(frame)==2*components);
        for(unsigned j=width;j<n;j++){
            const auto gap=[&](Scene& s){
                float d=0;
                for(unsigned a=3*j;a<3*j+3;a++){
                    const float x=s.out[a+3*n]-s.out[a];
                    d+=x*x;
                }
                return std::sqrt(d);
            };
            minFree=std::min(minFree,gap(unmarked));
            minSelected=std::min(minSelected,gap(full));
        }
    }
    REQUIRE(minFree<.028f);
    REQUIRE(minSelected>.035f);
}
void interCollision(){
    Scene unmarked,full;
    for(auto* s:{&unmarked,&full}){
        REQUIRE(s->run(sheet())==0);
        REQUIRE(s->run(sheet(2,false,.01f))==0);
    }
    REQUIRE(full.run(configure(1,false,true))==0);
    REQUIRE(full.run(configure(2,false,true))==0);
    Packet frame=simulation(2,.02f,.04f);
    body(frame,1);body(frame,2);
    REQUIRE(unmarked.run(frame)==2*components);
    REQUIRE(full.run(frame)==2*components);
    const auto gap=[&](Scene& s){return s.out[components+3*n-1]-s.out[3*n-1];};
    REQUIRE(gap(unmarked)>.035f);
    REQUIRE(std::abs(gap(unmarked)-gap(full))<tiny);
    // Disabling a participant removes it from the solver even when its
    // skinned output is still needed, and a reset restores free motion.
    frame=simulation(2,.02f,.04f);
    body(frame,1,0,17);body(frame,2,0,32,0);
    REQUIRE(unmarked.run(frame)==2*components);
    REQUIRE(std::abs(gap(unmarked)-.01f)<tiny);
}
void budgets(){
    Scene s;
    for(unsigned i=1;i<=64;i++)REQUIRE(s.run(sheet(float(i)))==0);
    REQUIRE(s.run(sheet(65))==-3);
    REQUIRE(s.run({4,25})==0);
    REQUIRE(s.run(sheet(65))==0);
    REQUIRE(s.run({5})==0);
    REQUIRE(s.run(sheet(65))==0);
}
}
int main(){
    packets();
    simulate();
    rigs();
    selfCollision();
    interCollision();
    budgets();
    std::puts("PolySpecs Cloth host checks passed");
}
