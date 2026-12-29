#include "world.hpp"
#include <array>
#include <cmath>
#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <limits>
#include <vector>

#define CHECK(condition) do {if(!(condition)){std::fprintf(stderr,"FAIL: %s line %d\n",#condition,__LINE__);std::abort();}} while(false)
namespace {
using Vec=std::vector<float>;
std::span<std::uint8_t> bytes(Vec& x) {
    return {reinterpret_cast<std::uint8_t*>(x.data()),x.size()*sizeof(float)};
}
struct Driver {
    ps::World world;
    Vec out=Vec(256);
    int run(Vec input) {return world.execute(bytes(input),bytes(out));}
};
Vec chainPacket(float kind=1,float fixed=1){
    Vec p={50,2,fixed,12,4,.0001f};
    for(int i=0;i<2;i++){
        p.insert(p.end(),{float(51+i),0,0,float(i),0,0,0,0,1,
            1,0,0,0,500,200,500,2,3, 0,0,0, 1,1,1, 0,0,0,1});
    }
    p.insert(p.end(),{0,1,0,0,0,0,1, 0,0,0,0,0,0,1,kind,0,500});
    for(int j=0;j<3;++j){
        float lock=(kind==1&&j==1)||(kind==2&&j==0)||kind==3?2.f:0.f;
        p.insert(p.end(),{lock,0,-1,1,0,0,1e6f,0,0});
    }
    return p;
}
void articulations(){
    auto init=[](Driver& d){CHECK(d.run({10,0,-9.81f,0,2,0,0})==0);};
    auto eq=[](float a,float b){return std::abs(a-b)<.0002f;};
    Driver d;
    CHECK(d.run(chainPacket())<0);init(d);
    auto packet=chainPacket();
    CHECK(d.run({51,51})<0&&d.run({53,51})<0);
    Vec cut=packet;
    for(size_t n=1;n<packet.size();++n){cut.resize(n);CHECK(d.run(cut)<0);cut=packet;}
    for(int i:{1,2,3,4,5,6,7,14,33,34,74,75,76,77,78,86,93}){
        auto invalid=packet;invalid[i]=std::numeric_limits<float>::quiet_NaN();
        CHECK(d.run(invalid)<0);
    }
    auto bad=packet;bad[34]=51;CHECK(d.run(bad)<0);
    bad=packet;bad[35]=1;CHECK(d.run(bad)<0);
    bad=packet;bad[88]=0;CHECK(d.run(bad)<0);
    CHECK(d.run(packet)==0&&d.run(packet)<0);
    CHECK(d.run({52,51,1,0})<0);
    CHECK(d.run({53,51})<0&&d.run({54,51,0})<0);
    d.out.resize(6);CHECK(d.run({51,51})==-2);d.out.resize(256);
    CHECK(d.run({51,51})==7&&d.out[0]==1&&d.out[1]==0&&d.out[4]==1&&d.out[5]==0&&d.out[6]==1);
    CHECK(d.run({51,51})<0);
    CHECK(d.run({57,51,0,1,2,3})==0&&d.run({57,52,1,4,5,6})==0);
    CHECK(d.run({57,51,0,0,1})<0&&d.run({57,51,2,1,1,1})<0&&d.run({57,52,1,0,0,0,1})<0);
    CHECK(d.run({53,51})==52&&eq(d.out[8],1)&&eq(d.out[10],3)&&eq(d.out[34],4)&&eq(d.out[36],6));
    CHECK(d.run({57,51,0,0,0,0})==0&&d.run({57,52,1,0,0,0})==0);
    CHECK(d.run({52,51,3,.25f,-.5f})==0);
    CHECK(d.run({53,51})==52);
    CHECK(eq(d.out[25],1.25f)&&eq(d.out[32],-.5f));
    CHECK(eq(d.out[47],.25f)&&eq(d.out[48],-.5f));
    CHECK(d.run({52,51,3,6})<0&&d.run({52,51,3,6,1,1})<0);
    CHECK(d.run({53,51})==52&&eq(d.out[47],.25f));
    CHECK(d.run({52,51,8,3,5,7,0,0,0,1})==0&&d.run({53,51})==52);
    CHECK(eq(d.out[24],3)&&eq(d.out[25],6.25f)&&eq(d.out[26],7)&&eq(d.out[48],-.5f));
    CHECK(d.run({54,51,0})==8&&d.out[0]==6&&d.out[1]==1&&eq(d.out[3],1));
    CHECK(d.run({54,51,1})==1&&eq(d.out[0],19.62f));
    CHECK(d.run({54,51,2})==1&&eq(d.out[0],0));
    CHECK(d.run({54,51,3,2})==1&&eq(d.out[0],4));
    CHECK(d.run({54,51,4,0,0,0,0,0,0,0,13,0,0,0,0})==1&&eq(d.out[0],-13));
    CHECK(d.run({54,51,5})==1&&eq(d.out[0],2));
    CHECK(d.run({54,51,3})<0&&d.run({54,51,4,0,0,0})<0);
    CHECK(d.run({52,51,6,0,19.62f})==0);
    CHECK(d.run({20,.02f,0,-9.81f,0,0})==3&&d.run({53,51})==52);
    CHECK(eq(d.out[47],.25f)&&eq(d.out[48],0));
    CHECK(d.run({52,51,4,0})==0);
    CHECK(d.run({56,52,0,39.62f,0,0,0,0})==0);
    CHECK(d.run({20,.02f,0,-9.81f,0,0})==3&&d.run({53,51})==52);
    CHECK(eq(d.out[48],.2f));
    CHECK(d.run({52,51,32,1})==0&&d.run({53,51})==52&&d.out[0]==1);
    CHECK(d.run({52,51,32,0})==0&&d.run({53,51})==52&&d.out[0]==0);
    auto settings=Vec{55,52};settings.insert(settings.end(),packet.end()-30,packet.end());
    settings[18]=300;settings[19]=25;settings[21]=.75f;
    CHECK(d.run(settings)==0);
    CHECK(d.run({20,.02f,0,0,0,0})==3&&d.run({53,51})==52);
    CHECK(d.out[51]>1&&std::abs(d.out[51]-d.out[49]*2)<.001f);
    for(int i=1;i<80;++i)CHECK(d.run({20,.02f,0,0,0,0})==3);
    CHECK(d.run({53,51})==52&&std::abs(d.out[47]-.75f)<.002f);
    settings[14]=0;CHECK(d.run(settings)<0);
    CHECK(d.run({14,52})==0&&d.run({53,51})<0);
}
Vec actor(float id,float type,float y,float mass);
Vec sphere(float id,float owner,float r,float trigger);
void articulatedWorlds(){
    for(int joint:{0,1,2,3})for(int fixed:{0,1}){
        Driver d;
        const int dofs=joint==3?3:joint?1:0;
        const int rows=fixed?6:12,cols=fixed?dofs:dofs+6;
        CHECK(d.run({10,0,-9.81f,0,2,0,0})==0);
        auto p=chainPacket(float(joint),float(fixed));
        CHECK(d.run(p)==0&&d.run(actor(51,0,0,1))<0);
        CHECK(d.run(sphere(4,51,.25f,0))==0&&d.run(sphere(5,52,.25f,0))==0);
        CHECK(d.run({51,51})==7&&d.out[0]==float(dofs));
        CHECK(d.run({54,51,0})==2+rows*cols&&d.out[0]==rows&&d.out[1]==cols);
        CHECK(d.run({54,51,1})==dofs&&d.run({54,51,5})==dofs*dofs);
        CHECK(d.run({53,51})==47+5*dofs);
        CHECK(d.run({52,51,8,0,4,0,0,0,0,1})==0);
        if(!fixed){
            CHECK(d.run({52,51,16,1,2,3,0,0,0})==0);
            CHECK(d.run({53,51})==47+5*dofs);
            CHECK(d.out[8]==1&&d.out[9]==2&&d.out[10]==3);
        }
        if(joint==3){
            CHECK(d.run({52,51,3,.1f,.05f,.05f,.2f,.3f,.4f})==0);
            CHECK(d.run({53,51})==62&&std::abs(d.out[49]-.05f)<1e-6f);
        }
        CHECK(d.run({20,.02f,0,-9.81f,0,0})==3&&d.run({53,51})==47+5*dofs);
        if(fixed)CHECK(std::abs(d.out[2]-4)<.0002f);
        else CHECK(d.out[2]>4&&d.out[3]>.02f);
        CHECK(d.run({14,51})==0&&d.run({53,51})<0);
        CHECK(d.run(p)==0&&d.run({51,51})==7&&d.run({99})==0);
    }
    Driver swarm;swarm.out.resize(1600);
    CHECK(swarm.run({10,0,-9.81f,0,2,0,0})==0);
    // Three siblings and three further children, in depth-first order.
    auto p=chainPacket(2,1);
    p[1]=7;
    auto child=Vec(p.begin()+34,p.end());
    for(int i:{2,3,4,5,6}){
        child[0]=float(i+51);child[1]=float(i%2?0:i-1);
        child[2]=float(i/2);child[3]=float(i%2?1:2);
        p.insert(p.end(),child.begin(),child.end());
    }
    CHECK(swarm.run(p)==0&&swarm.run({51,51})==22&&swarm.out[0]==6);
    unsigned seen=0;
    for(int i=1;i<=6;++i){
        CHECK(swarm.out[3*i+3]==1&&swarm.out[3*i+2]>=0&&swarm.out[3*i+2]<6);
        seen|=1u<<unsigned(swarm.out[3*i+2]);
    }
    CHECK(seen==63&&swarm.run({54,51,0})==218);
    CHECK(swarm.run({52,51,1,.1f,.2f,.3f,.4f,.5f,.6f})==0&&swarm.run({53,51})==192);
    for(int i=0;i<6;i++)CHECK(std::abs(swarm.out[162+i]-.1f*(i+1))<1e-6f);
    CHECK(swarm.run({14,55})==0&&swarm.run({51,51})<0);
    auto root=chainPacket();root[1]=1;root.resize(34);
    CHECK(swarm.run(root)==0&&swarm.run({51,51})==4);
    CHECK(swarm.run({54,51,0})==2&&swarm.run({53,51})==24);
}
void queries() {
    Driver a,b;
    CHECK(a.run({0})==1 && a.out[0]==412);
    CHECK(b.run({0})==1 && b.out[0]==412);
    CHECK(a.run({})==-1);
    CHECK(a.run({1.7f})==-1);
    CHECK(a.run({8e7f})==-1);
    CHECK(a.run({std::numeric_limits<float>::quiet_NaN()})==-1);
    CHECK(a.run({1,1,4,3,1})<0);
    CHECK(a.run({1,1,4,3,1, -1,0,-1, 0,0,1, 1,0,-1, 0,1,3})<0);
    Vec tri={1,1,4,3,1, -1,0,-1, 0,0,1, 1,0,-1, 0,1,2};
    Vec body={2, 2,0,.35f,0,0,0,0,1,.5f,0,0,0, 4,0,0,0,0,0,0,1,1,1,1,1};
    CHECK(a.run(tri)==0 && a.run(tri)<0);
    CHECK(a.run(body)==5 && a.out[0]==1 && std::abs(a.out[1]-.15f)<1e-5f && a.out[3]>.999f);
    CHECK(b.run(body)==-4);
    CHECK(b.run(tri)==0 && a.run({99})==0 && b.run(body)==5 && a.run(body)==-4);
    body[3]=2;
    CHECK(b.run(body)==5 && b.out[0]==0);
    body[8]=0;
    CHECK(b.run(body)==-1);
    CHECK(b.run({3,1,0,0,0,0,0,0,1,.5f,.25f,.2f,0,1,0,0})==3 && b.out[0]==.5f);
    b.out.clear();
    CHECK(b.run({0})==-2);
    CHECK(b.run({99})==0);
}
Vec actor(float id,float type,float y,float mass=1) {
    return {11,id,type, 0,y,0,0,0,0,1, 0,1,0, 0,.05f,1e7f,12,10,.005f,6,1,
        mass,0,0,0,0,1,1,1,0,0,0,1};
}
Vec sphere(float id,float owner,float r,float trigger=0) {
    return {12,id,owner,trigger, 0,65535,65535,0,0,0,0,0,0,.01f,.6f,.6f,0,0,0,
        2,0,0,0,0,0,0,1,r,0,0,0};
}
#ifdef POLYSPECS_VEHICLES
void vehicles(){
    Driver d;
    CHECK(d.run({10,0,-9.81f,0,2,0,0})==0);
    auto box=[](float id,float owner,float x,float y,float z,float trigger=0){
        return Vec{12,id,owner,trigger,0,65535,65535,0,0,0,0,0,0,.01f,.6f,.6f,0,0,0,
            1,0,0,0,0,0,0,1,x,y,z,0};
    };
    CHECK(d.run(actor(1,0,-.5f))==0&&d.run(box(1,1,200,.5f,200))==0);
    CHECK(d.run(actor(2,1,.55f,1200))==0&&d.run(box(2,2,.8f,.15f,1.5f))==0);
    // A trigger just above the road and the chassis must be ignored.
    CHECK(d.run(actor(3,0,.04f))==0&&d.run(box(3,3,100,.01f,100,1))==0);
    Vec rig={40,2,5,5,2,0,4};
    for(int i=0;i<4;i++)rig.insert(rig.end(),{
        float(10+i),i%2?.8f:-.8f,0,i<2?1.25f:-1.25f,0,0,0,1,0,65535,65535,0,0,0,0,0,
        20,.35f,.25f,.3f,35000,4500,.5f,0,0,.4f,1,.8f,.5f,1,.2f,1,.5f,.75f,1});
    auto drive=[&](float torque,float brake,float steering){
        Vec p={42,2,4};
        for(int i=0;i<4;i++)p.insert(p.end(),{float(10+i),torque,brake,i<2?steering:0,0,0});
        CHECK(d.run(p)==0);
    };
    auto step=[&](int count){
        for(int i=0;i<count;i++)CHECK(d.run({20,.02f,0,-9.81f,0,0})==28);
    };
    auto read=[&](){CHECK(d.run({43,2})==80);};
    CHECK(d.run(rig)==4);
    for(int i=0;i<4;i++)CHECK(d.out[i]==300);
    CHECK(d.run({42,2,1})<0&&d.run({42,2,4,10,500,0,0,0,0,11})<0);
    for(auto index:{1,3,6,7,24,35}){
        auto bad=rig;
        bad[index]=-1;
        CHECK(d.run(bad)<0);
    }
    auto duplicate=rig;
    duplicate[7+(rig.size()-7)/4]=10;
    CHECK(d.run(duplicate)<0);
    d.out.resize(2);
    CHECK(d.run(rig)==-2&&d.run({43,2})==-2);
    d.out.resize(256);
    step(80);
    CHECK(std::abs(d.out[4])<1e-4f&&d.out[5]>.44f&&d.out[5]<.59f&&std::abs(d.out[6])<1e-4f);
    read();
    for(int i=0;i<80;i+=20){
        CHECK(d.out[i+4]==1&&d.out[i+3]>0&&d.out[i+3]<.3f&&d.out[i+9]>.99f);
        CHECK(d.out[i+13]>.99f&&d.out[i+14]>.99f&&d.out[i+17]>0);
    }
    drive(400,0,0);step(100);
    CHECK(d.out[6]>4&&d.out[13]>5);
    read();
    const float speed=d.out[1],angle=d.out[2];
    CHECK(speed>0);
    CHECK(d.run(rig)==4);
    read();
    CHECK(d.out[1]==speed&&d.out[2]==angle);
    drive(120,0,.175f);step(40);
    CHECK(d.out[4]>.5f&&d.out[11]>1);
    drive(0,1500,0);step(100);
    CHECK(std::abs(d.out[13])<.5f);
    CHECK(d.run({15,10,1,1})==0);
    drive(-120,0,0);step(1);read();
    CHECK(!d.out[4]&&d.out[24]==1);
    CHECK(d.run({15,10,1,0})==0);
    step(1);read();CHECK(d.out[4]==1);
    CHECK(d.run({13,1})==0);
    step(3);read();CHECK(!d.out[4]&&d.out[3]==.3f&&d.out[17]==0);
    CHECK(d.run({41,2})==0&&d.run({43,2})==-4);
    CHECK(d.run(rig)==4);
    CHECK(d.run(actor(2,2,0))==0&&d.run({43,2})==-4&&d.run(rig)==-3);
    CHECK(d.run(actor(2,1,0))==0&&d.run(rig)==4&&d.run({14,2})==0&&d.run({43,2})==-4);
    CHECK(d.run({99})==0);
}
#endif
void largeIsland(){
    Driver d;
    CHECK(d.run({10,0,-9.81f,0,2,0,0})==0);
    // A dynamic shape can land on a static collider beyond both old limits.
    constexpr int last=4628;
    for(int id=1;id<=last;id++){
        Vec platform=actor(float(id),0,0);
        platform[3]=float((id-last)*2);
        CHECK(d.run(platform)==0);
        CHECK(d.run(sphere(float(id),float(id),.5f))==0);
    }
    CHECK(d.run(actor(last+1,1,.8f))==0);
    CHECK(d.run(sphere(last+1,last+1,.5f))==0);
    CHECK(d.run({20,.02f,0,-9.81f,0,0})>0&&d.out[1]==1);
    CHECK(d.run({13,last})==0);
    CHECK(d.run({14,last})==0);
    CHECK(d.run({20,.02f,0,-9.81f,0,0})>0);
}
void settings(){
    for(int mode=0;mode<4;++mode)for(int other:{0,2}){
        Driver a;
        CHECK(a.run({10,0,0,0,2,float(128|(mode<<5)),0})==0);
        CHECK(a.run(actor(1,2,1.5f))==0&&a.run(actor(2,float(other),0))==0);
        CHECK(a.run(sphere(1,1,.5f))==0&&a.run(sphere(2,2,.5f))==0);
        CHECK(a.run({18,1})==0&&a.run({18,0})==0&&a.run({18,2})<0);
        for(float y:{.7f,.6f})
            CHECK(a.run({20,.02f,0,0,0,1,1,8,0,y,0,0,0,0,1})>0);
        CHECK((a.out[1]>0)==bool(mode&(other?1:2)));
    }
    Driver grid;
    CHECK(grid.run({10,0,-9.81f,0,2,256,0})==0);
    CHECK(grid.run({19,-5,-5,-5,5,5,5,4})==0);
    CHECK(grid.run(actor(1,1,.8f))==0&&grid.run(actor(2,0,0))==0);
    CHECK(grid.run(sphere(1,1,.5f))==0&&grid.run(sphere(2,2,.5f))==0);
    CHECK(grid.run({20,.02f,0,-9.81f,0,0})>0&&grid.out[1]>0);
    CHECK(grid.run({19,-2,-2,-2,2,2,2,17})<0);
    CHECK(grid.run({19,1,1,1,1,1,1,1})<0);
    CHECK(grid.run({19,-2,-2,-2,2,2,2,2})==0);
    CHECK(grid.run({20,.02f,0,-9.81f,0,0})>0&&grid.out[1]>0);
}
void constrainedContact(){
    // Unity 6000.2, 15 fixed steps. A non-slipping capsule in contact
    // with a rotating box, with the axes locked before or after attachment.
    for(int late=0;late<2;++late){
        Driver d;
        CHECK(d.run({10,0,-9.81f,0,2,0,0})==0);
        Vec body=actor(1,1,0);
        if(!late)body[10]=112;
        CHECK(d.run(body)==0);
        CHECK(d.run(actor(2,2,-.1f))==0);
        CHECK(d.run({12,1,1,0,0,65535,65535,0,0,0,0,0,0,.01f,.6f,.6f,0,0,0,
                     3,0,.9f,0,0,0,.7071068f,.7071068f,.3f,.6f,0,0})==0);
        CHECK(d.run({12,2,2,0,0,65535,65535,0,0,0,0,0,0,.01f,.6f,.6f,0,0,0,
                     1,0,0,0,0,0,0,1,1,.1f,1,0})==0);
        if(late){body[10]=112;CHECK(d.run(body)==0);}
        constexpr float half=.00872664626f;
        for(int i=1;i<=15;++i){
            const float k=std::sin(i*half)/std::sin(half);
            CHECK(d.run({20,.02f,0,-9.81f,0,1,2,8,0,-.1f,0,
                         -.0016421f*k,-.0069979f*k,.0049483f*k,std::cos(i*half)})==53);
        }
        const int k=d.out[3]==1?3:28;
        CHECK(d.out[k]==1);
        CHECK(std::abs(d.out[k+1]+.0165622f)<.00001f);
        CHECK(std::abs(d.out[k+2]-.0023848f)<.00001f);
        CHECK(std::abs(d.out[k+3]+.0023362f)<.00001f);
    }
}
void editedSurfaces(){
    Driver d;
    const Vec tri={1,12,4,3,1, -1,0,-1, 0,0,1, 1,0,-1, 0,1,2};
    const Vec ground={12,5,1,0, 0,65535,65535,0,0,0,0,0,0,.01f,.6f,.6f,0,0,0,
        4,0,0,0,0,0,0,1,1,1,1,12};
    CHECK(d.run({10,0,-9.81f,0,2,0,0})==0);
    CHECK(d.run(actor(1,0,0))==0);
    CHECK(d.run({6,12})==-4);
    CHECK(d.run(tri)==0);
    CHECK(d.run({6,12,1})<0);
    d.out.clear();CHECK(d.run({6,12})==-2);d.out.resize(256);
    CHECK(d.run(ground)==0);
    CHECK(d.run({6,12})==1&&d.out[0]==0);
    CHECK(d.run({13,5})==0);
    CHECK(d.run({6,12})==1&&d.out[0]==1);
    CHECK(d.run(ground)==-4);
    CHECK(d.run(tri)==0&&d.run(ground)==0);
    CHECK(d.run({14,1})==0);
    CHECK(d.run({6,12})==1&&d.out[0]==1);
}
void terrain() {
    Driver d;
    constexpr int n=33;
    Vec tile(3+(n*n+1)/2,0);
    tile[0]=7;tile[1]=10;tile[2]=n;
    auto set=[&](int x,int z,int h) {
        auto* bytes=reinterpret_cast<unsigned char*>(tile.data()+3);
        bytes[(z*n+x)*2]=h&255;bytes[(z*n+x)*2+1]=(h>>8)&255;
    };
    CHECK(d.run({7,10,4097})<0 && d.run({7,10,47})<0);
    set(32,2,0x8000);CHECK(d.run(tile)<0);set(32,2,0);
    set(8,8,32767);CHECK(d.run(tile)<0);set(8,8,0);
    set(32,32,10);
    set(4,9,1000);set(5,9,2000);set(4,10,2500);set(5,10,3000);
    set(10,5,0x8000);
    CHECK(d.run(tile)==0 && d.run(tile)<0);
    Vec ray={8,6,0,0,0,0,0,0,1,32,32.766f,32,10, 4.25f,5,9.75f, 0,-1,0,10,0};
    CHECK(d.run(ray)==11&&d.out[0]==1&&std::abs(d.out[1]-2.75f)<.00001f);
    CHECK(d.out[8]==-1&&d.out[6]>.5f&&d.out[9]>=0&&d.out[10]>=0);
    ray[13]=10.25f;ray[15]=5.25f;CHECK(d.run(ray)==1&&d.out[0]==0);
    ray[17]=-2;CHECK(d.run(ray)<0);
    ray.resize(19);CHECK(d.run(ray)<0);
    Vec cast={4,2, 4.25f,5,9.75f,0,0,0,1,.01f,0,0,0, 6,0,0,0,0,0,0,1,32,32.766f,32,10, 0,-1,0,10,0};
    CHECK(d.run(cast)==9 && d.out[0]==1);
    // Diagonal [4,9] to [5,10]. y = 1 + .75*1.5 + .25*.5.
    CHECK(std::abs(d.out[1]-(5-2.25f-.01f*std::sqrt(3.5f)))<.0001f);
    CHECK(d.out[5]<-.26f && d.out[6]>.53f && d.out[7]<-.80f);
    cast[2]=10.25f;cast[4]=5.5f;
    CHECK(d.run(cast)==1 && d.out[0]==0);
    cast[4]=6.5f;CHECK(d.run(cast)==9 && d.out[0]==1);
    cast[13]=4;CHECK(d.run(cast)<0);
    CHECK(d.run({10,0,-9.81f,0,2,0,0})==0);
    CHECK(d.run(actor(1,0,0))==0);
    CHECK(d.run({12,2,1,0, 0,65535,65535,0,0,0,0,0,0,.01f,.6f,.6f,0,0,0,
        6,0,0,0,0,0,0,1,32,32.766f,32,10})==0);
    CHECK(d.run({6,10})==1 && d.out[0]==0);
    CHECK(d.run({13,2})==0);
    CHECK(d.run({6,10})==1 && d.out[0]==1);
}
void angularLocks(){
    Driver d;
    CHECK(d.run({10,0,0,0,2,0,0})==0);
    auto body=actor(1,1,0,3);
    body[10]=32;body[14]=0;body[22]=2;body[27]=2;body[28]=4;
    CHECK(d.run(body)==0);
    CHECK(d.run({16,1,1})==14&&d.out[4]==0&&d.out[13]==1);
    CHECK(d.run({16,1,2})<0&&d.run({16,1,1,0})<0);
    // VelocityChange integrates once. The next frame keeps the two free
    // components in the rotated axes (Unity 6.7 Flywheel, tilted Y axis).
    CHECK(d.run({20,.02f,0,0,0,1,1,2048,.7f,.1f,1.4f})==28);
    const auto eq=[](float a,float b){return std::abs(a-b)<.00001f;};
    auto projected=[&](){
        CHECK(eq(d.out[14],.70279819f)&&eq(d.out[15],.000049f)&&eq(d.out[16],1.39859748f));
    };
    projected();
    CHECK(d.run({20,.02f,0,0,0,0})==28);
    projected();
    body[10]=112;
    body[22]=4;
    CHECK(d.run(body)<0);
    body[22]=7;
    CHECK(d.run(body)==0&&d.run({16,1})==10&&d.out[4]==2);
    CHECK(d.run({20,.02f,0,0,0,1,1,2048,.7f,.1f,1.4f})==28);
    CHECK(eq(d.out[14],0)&&eq(d.out[15],0)&&eq(d.out[16],0));
    CHECK(d.run({20,.02f,0,0,0,1,1,16})==28&&d.out[17]==1);
}
void kinematicMass(){
    Driver d;
    CHECK(d.run({10,0,-9.81f,0,2,0,0})==0);
    CHECK(d.run({1,1,4,3,1, -1,0,-1, 0,0,1, 1,0,-1, 0,1,2})==0);
    CHECK(d.run(actor(1,2,0,2))==0);
    CHECK(d.run({12,1,1,0, 0,65535,65535,0,0,0,0,0,0,.01f,.6f,.6f,0,0,0,
        4,0,0,0,0,0,0,1,1,1,1,1})==0);
    auto inertia=[&](float x,float diagonal){
        CHECK(d.run({16,1})==10&&std::abs(d.out[0]-x)<1e-6f);
        for(int i=3;i<6;i++)CHECK(std::abs(d.out[i]-diagonal)<1e-5f);
    };
    inertia(0,1);
    auto offset=sphere(2,1,.5f);
    offset[20]=.25f;
    CHECK(d.run(offset)==0);
    inertia(0,1);
    CHECK(d.run({13,1})==0);
    inertia(0,1);
    CHECK(d.run(actor(1,1,0,2))==0);
    inertia(.25f,.2f);
    CHECK(d.run(actor(1,2,0,2))==0);
    CHECK(d.run(sphere(2,1,.25f))==0);
    inertia(.25f,.2f);
    CHECK(d.run(actor(1,1,0,2))==0);
    inertia(0,.05f);
}
void triggerPairs() {
    // Exactly one found/lost record, never a solver impulse. The JS layer
    // notifies each participant and supplies Stay while the pair is live.
    for(int moving=1;moving<=2;++moving)for(int other=0;other<=2;++other){
        Driver d;
        Vec tick={20,.02f,0,0,0,0};
        const int size=other?53:28;
        CHECK(d.run({10,0,0,0,2,0,0})==0);
        CHECK(d.run(actor(11,float(moving),0))==0);
        CHECK(d.run(actor(12,float(other),.5f))==0);
        CHECK(d.run(sphere(61,11,1,1))==0);
        CHECK(d.run(sphere(62,12,1,1))==0);
        auto step=[&](float y,int phase){
            Vec move={20,.02f,0,0,0,1,11,1,0,y,0,0,0,0,1};
            CHECK(d.run(move)==size && d.out[1]==(phase?1:0));
            for(int k=3;k<size;k+=25){
                CHECK(std::abs(d.out[k+2]-(d.out[k]==11?y:.5f))<1e-5f);
                CHECK(std::abs(d.out[k+9])<1e-5f);
            }
            if(phase){
                CHECK(d.run({21})==13);
                CHECK((d.out[0]==61&&d.out[1]==62)||(d.out[0]==62&&d.out[1]==61));
                CHECK(d.out[2]==phase);
            }
        };
        step(0,3);
        CHECK(d.run(tick)==size&&d.out[1]==0);
        step(4,4);
        CHECK(d.run({15,61,62,1})==0);
        step(0,0);
        step(4,0);
        CHECK(d.run({15,62,61,0})==0);
        step(0,3);
        CHECK(d.run({13,62})==0);
        CHECK(d.run(tick)==size&&d.out[1]==0);
        auto masked=sphere(63,12,1,1);
        masked[5]=masked[6]=0;
        CHECK(d.run(masked)==0);
        step(0,0);
    }
    // No Rigidbody, no trigger event.
    Driver fixed;
    CHECK(fixed.run({10,0,0,0,2,0,0})==0);
    for(int i=1;i<=2;i++){
        CHECK(fixed.run(actor(float(i),0,0))==0);
        CHECK(fixed.run(sphere(float(i),float(i),.5f,1))==0);
    }
    CHECK(fixed.run({20,.02f,0,0,0,0})==3&&fixed.out[1]==0);
}
void dynamics() {
    Driver d;
    Vec tick={20,.02f,0,-9.81f,0,0};
    CHECK(d.run(tick)==-1);
    CHECK(d.run({10,0,-9.81f,0,2,0,0})==0);
    CHECK(d.run({10,0,-9.81f,0,2,0,0})<0);
    CHECK(d.run(actor(1,1,.75f,2))==0);
    CHECK(d.run(actor(2,0,0))==0);
    CHECK(d.run(sphere(1,1,.2f))==0&&d.run(sphere(2,2,.25f))==0);
    CHECK(d.run(sphere(3,99,.5f))==-4);
    CHECK(d.run({16,1})==10&&std::abs(d.out[3]-.032f)<1e-5f);
    // A truncated or overlong packet cannot apply its initial impulse.
    CHECK(d.run({20,.02f,0,-9.81f,0,1,1,256,1,0})<0);
    CHECK(d.run({20,.02f,0,-9.81f,0,1,1,256,1,0,0,0})<0);
    d.out.resize(27);CHECK(d.run(tick)==-2);
    d.out.resize(256);
    CHECK(d.run(tick)==28&&d.out[0]==1&&d.out[3]==1);
    CHECK(d.out[4]==0&&d.out[5]<.75f&&d.out[5]>.746f&&d.out[11]==0);
    bool landed=false;
    for(int i=0;i<60;i++){
        CHECK(d.run(tick)==28);
        if(d.out[1]>0){
            CHECK(d.run({21})==13);
            if(d.out[2]==0){
                CHECK(std::abs(d.out[7])>.999f&&std::abs(d.out[10])>1);
                landed=true;
            }
        }
    }
    CHECK(landed);
    CHECK(d.run({15,2,1,1})==0);
    for(int i=0;i<30;i++)CHECK(d.run(tick)==28);
    // Reset filtering need not wake an already sleeping actor.
    CHECK(d.run({20,.02f,0,-9.81f,0,1,1,32})==28);
    for(int i=0;i<30;i++)CHECK(d.run(tick)==28);
    CHECK(d.out[5]<0);
    CHECK(d.run({15,1,2,0})==0);
    CHECK(d.run({13,2})==0&&d.run({14,1})==0&&d.run({14,2})==0);
    CHECK(d.run(tick)==3&&d.out[0]==0);
    CHECK(d.run({99})==0&&d.run({99})==0);
}
void joints() {
    Driver d;
    Vec j={30,7,1,3,0,0,-1,-1,1,1,0,0,0,0,0,0,1,0,1,0,0,0,0,1};
    Vec tick={20,.02f,0,-9.81f,0,0};
    CHECK(d.run({10,0,-9.81f,0,2,0,0})==0);
    CHECK(d.run(j)==-4);
    CHECK(d.run(actor(3,1,1))==0&&d.run(sphere(5,3,.1f))==0);
    CHECK(d.run(j)==0);
    Vec truncated=j;truncated[2]=4;
    CHECK(d.run(truncated)==-1);
    CHECK(d.run(tick)==28&&std::abs(d.out[5]-1)<.0001f);
    CHECK(d.run({32})==9&&d.out[0]==7&&std::abs(d.out[2]-9.81f)<.001f);
    j[6]=1;
    CHECK(d.run(j)==0&&d.run(tick)==28&&d.out[2]==1);
    CHECK(d.run({21})==1&&d.out[0]==7);
    j[6]=-1;
    CHECK(d.run(j)==0&&d.run({32})==9);
    CHECK(d.run({14,3})==0&&d.run({32})==0);
    CHECK(d.run({31,7})==0&&d.run(tick)==3);
}
void sweeps(){
    Driver d;
    Vec packet={4, 2,0,0,0,0,0,0,1,.25f,0,0,0, 1,0,0,2,0,0,0,1,.5f,.25f,.25f,0,
                0,0,1,4,0};
    CHECK(d.run(packet)==9&&d.out[0]==1&&std::abs(d.out[1]-1.5f)<.0001f&&d.out[7]<-.9999f);
    packet[27]=2;CHECK(d.run(packet)<0);
    packet[27]=1;packet[16]=.2f;
    CHECK(d.run(packet)==9&&d.out[0]==2&&d.out[1]==0);
    packet[0]=5;packet.resize(25);
    CHECK(d.run(packet)==1&&d.out[0]==1);
    packet[16]=2;CHECK(d.run(packet)==1&&d.out[0]==0);
}
void characters(){
    Driver d;
    const Vec base={24, 0,1.9f,0, 0,-2,0, 0,1,0,
        .25f,1.3f,.01f,.3f,.7071068f,.001f,1.f/30,3,1};
    Vec drop=base;
    drop.insert(drop.end(),{0,1,0,-.5f,0,0,0,0,1,10,.5f,10,0});
    auto landing=[&]{
        CHECK(d.run(drop)==16);
        CHECK(std::abs(d.out[1]+.99f)<.00001f);
        CHECK(d.out[3]==4&&d.out[4]==1&&d.out[5]==1);
        CHECK(d.out[7]>.9999f&&d.out[13]==-1&&d.out[15]==2);
    };
    landing();
    for(int i=0;i<20;i++)landing();
    Vec corner=drop;
    corner[2]=.91f;corner[4]=3;corner[5]=-.03f;corner[6]=.5f;
    corner[18]=2;
    corner.insert(corner.end(),{1,1,2.1f,1,0,0,0,0,1,.1f,2,10,0});
    CHECK(d.run(corner)==27&&d.out[3]==5&&d.out[4]==2);
    CHECK(std::abs(d.out[0]-1.74f)<.001f&&std::abs(d.out[2]-.5f)<.001f);
    CHECK(d.out[5]==2&&d.out[16]==1&&d.out[6]<-.99f&&std::abs(d.out[21])<.001f);
    // Per-pass directions and lengths, including the step down.
    CHECK(d.out[12]>.98f&&d.out[13]==0&&d.out[24]==-1);
    CHECK(std::abs(d.out[26]-.33f)<.00001f);
    d.out.resize(5);CHECK(d.run(corner)==-2);d.out.resize(256);
    landing();
    for(size_t n=1;n<drop.size();n++)CHECK(d.run(Vec(drop.begin(),drop.begin()+n))<0);
    for(const auto& [slot,value]:std::vector<std::pair<size_t,float>>{{8,0},{10,0},{11,-1},{13,99},
        {15,-1},{16,-1},{17,4},{18,16385},{19,2},{20,0},{28,-1},{6,std::numeric_limits<float>::quiet_NaN()}}){
        auto bad=drop;bad[slot]=value;CHECK(d.run(bad)<0);
    }
    landing();
    Vec mesh=base;mesh.insert(mesh.end(),{0,4,0,0,0,0,0,0,1,1,1,1,12});
    CHECK(d.run(mesh)==-4);
    const Vec tri={1,12,4,3,1, -3,0,-3, 0,0,3, 3,0,-3, 0,1,2};
    CHECK(d.run(tri)==0);
    CHECK(d.run(mesh)>=16&&d.out[3]==4&&std::abs(d.out[1]+.99f)<.0001f);
    CHECK(d.run({6,12})==1&&d.out[0]==1);
    CHECK(d.run(mesh)==-4);
    CHECK(d.run(tri)==0&&d.run(mesh)>=16);
    CHECK(d.run({99})==0);
    landing();
}
void immediateContacts(){
    Driver d;
    auto eq=[](float a,float b){return std::abs(a-b)<.00001f;};
    auto sphere=[](float x){return Vec{2,x,0,0,0,0,0,1,.5f,0,0,0, 0,0,0,1};};
    auto append=[](Vec& v,const Vec& part){v.insert(v.end(),part.begin(),part.end());};
    Vec pairs={9,4,.02f};
    for(float x:{.75f,1.3f,1.01f,-.5f}){
        append(pairs,sphere(0));append(pairs,sphere(x));
    }
    CHECK(d.run(pairs)==25);
    // PhysX returns the witness point on the second sphere.
    CHECK(d.out[0]==1&&eq(d.out[1],-1)&&eq(d.out[4],.25f)&&eq(d.out[7],-.25f));
    CHECK(d.out[8]==0&&d.out[9]==1&&eq(d.out[16],.01f));
    CHECK(d.out[17]==1&&eq(d.out[18],1)&&eq(d.out[24],-.5f));
    Vec box={1,0,0,0,0,0,0,1,1,1,1,0,0,0,0,1},second=box;
    second[2]=1.75f;
    Vec flat={9,1,0};
    append(flat,box);append(flat,second);
    for(int repeat=0;repeat<3;repeat++){
        CHECK(d.run(flat)==29&&d.out[0]==4);
        for(int i=0;i<4;i++)CHECK(eq(d.out[2+7*i],-1)&&eq(d.out[7+7*i],-.25f));
    }
    d.out.resize(24);CHECK(d.run(pairs)==-2);
    d.out.resize(256);
    for(size_t n=1;n<flat.size();++n)CHECK(d.run(Vec(flat.begin(),flat.begin()+n))<0);
    for(size_t n=1;n<flat.size();++n){
        Vec invalid=flat;invalid[n]=std::numeric_limits<float>::quiet_NaN();
        CHECK(d.run(invalid)<0);
    }
    auto invalid=flat;
    invalid[1]=33;CHECK(d.run(invalid)<0);
    invalid=flat;invalid[2]=-1;CHECK(d.run(invalid)<0);
    invalid=flat;invalid[11]=0;CHECK(d.run(invalid)<0);
    invalid=flat;invalid[18]=0;CHECK(d.run(invalid)<0);
    invalid=flat;invalid.push_back(1);CHECK(d.run(invalid)<0);
    CHECK(d.run({99})==0&&d.run(flat)==29);
}
void contactEdits(){
    struct Callback {
        Driver* driver;
        int mode,calls=0;
        static int edit(void* context,std::span<std::uint8_t> data) noexcept {
            auto& ctx=*static_cast<Callback*>(context);
            ctx.calls++;
            CHECK(data.size()==4*(3+33+15));
            Vec packet(data.size()/4);
            std::memcpy(packet.data(),data.data(),data.size());
            CHECK(packet[0]==51&&packet[1]==1&&packet[2]==0&&packet[5]==1);
            // Do not release or mutate a world while PhysX is using it.
            CHECK(ctx.driver->run({99})==-7);
            CHECK(ctx.driver->run({20,.02f,0,-9.81f,0,0})==-7);
            if(ctx.mode==1)packet[36+10]=0;
            if(ctx.mode==2)packet[5]=12;
            if(ctx.mode==3)packet[36+3]=std::numeric_limits<float>::quiet_NaN();
            if(ctx.mode==4)packet[36+10]=-1;
            if(ctx.mode==5)packet[32]=-1;
            if(ctx.mode==6)packet[4]=0;
            if(ctx.mode==7)packet[36+11]=2;
            if(ctx.mode==8)packet[36+13]=std::numeric_limits<float>::infinity();
            std::memcpy(data.data(),packet.data(),data.size());
            return ctx.mode==9?-1:(ctx.mode==0?0:1);
        }
    };
    for(int mode=0;mode<=9;++mode){
        Driver d;
        CHECK(d.run({10,0,-9.81f,0,2,0,0})==0);
        CHECK(d.run(actor(1,1,.75f))==0&&d.run(actor(2,0,0))==0);
        auto ball=sphere(1,1,.2f);
        ball[7]=4;CHECK(d.run(ball)<0);
        ball[7]=8;CHECK(d.run(ball)==0&&d.run(sphere(2,2,.25f))==0);
        Callback cb{&d,mode};
        ps::ContactSink sink{&cb,Callback::edit};
        Vec step={20,.02f,0,-9.81f,0,0};
        for(int i=0;i<22&&!cb.calls;++i){
            const auto code=d.world.execute(bytes(step),bytes(d.out),&sink);
            if(cb.calls&&mode>=2){CHECK(code==-7);break;}
            CHECK(code==28);
            if(cb.calls){
                const auto y=d.out[5];
                if(mode==0)CHECK(y>.43f);
                if(mode==1)CHECK(y<.44f);
            }
        }
        CHECK(cb.calls>0);
        const auto calls=cb.calls;
        CHECK(d.run(step)==28&&cb.calls==calls);
        CHECK(d.run({99})==0);
    }
}
void contactHeaders(){
    Driver d;
    CHECK(d.run({10,0,-9.81f,0,2,0,0,2})<0);
    CHECK(d.run({10,0,-9.81f,0,2,0,0,1})==0);
    CHECK(d.run(actor(1,1,.75f))==0&&d.run(actor(2,0,0))==0);
    CHECK(d.run(sphere(1,1,.2f))==0&&d.run(sphere(2,2,.25f))==0);
    bool impact=false;
    for(int k=0;k<22;k++){
        CHECK(d.run({20,.02f,0,-9.81f,0,0})==28);
        if(d.out[1]==0){CHECK(d.run({22})==0);continue;}
        CHECK(d.out[1]==1);
        CHECK(d.run({21})==13);
        const int incoming=d.out[0]==1?4:10;
        CHECK(d.run({22,1})<0);
        d.out.resize(14);CHECK(d.run({22})==-2);
        d.out.resize(256);
        CHECK(d.run({22})==15&&d.out[0]==1&&d.out[1]==1&&d.out[2]==-1);
        CHECK(d.out[incoming]<-1);
        impact=true;break;
    }
    CHECK(impact);
    CHECK(d.run({99})==0&&d.run({10,0,-9.81f,0,2,0,0})==0&&d.run({22})<0);
}
}
int main() {
    contactEdits(); contactHeaders(); immediateContacts(); articulations(); articulatedWorlds();
    angularLocks();kinematicMass();largeIsland();editedSurfaces();terrain();constrainedContact();settings();
#ifdef POLYSPECS_VEHICLES
    vehicles();
#endif
    queries();sweeps();characters();triggerPairs();dynamics();joints();queries();
    return 0;
}
