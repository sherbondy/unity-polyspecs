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
}
int main() {
    kinematicMass();largeIsland();editedSurfaces();terrain();constrainedContact();settings();
#ifdef POLYSPECS_VEHICLES
    vehicles();
#endif
    queries();sweeps();dynamics();joints();queries();
    return 0;
}
