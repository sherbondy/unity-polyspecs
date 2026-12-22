// Host-side packet contract. Uses the same dispatcher as both target libraries.
#include "core2d.hpp"
#include "commands.hpp"
#include "packet.hpp"

#include <array>
#include <cassert>
#include <cmath>
#include <cstdio>
#include <limits>

using namespace ps::core2d;
namespace {
struct Request {
    std::array<uint8_t,1024> source{},result{};
    Output w{source};
    Request(Op op){w.word(static_cast<unsigned>(op));}
    int send(World& hub){
        return hub.execute({source.data(),size_t(w.count)*4},result);
    }
    Input read(World& hub,int expected){
        const int rc=send(hub);
        if(rc!=expected)std::fprintf(stderr,"Operation %d: expected %d words, got %d\n",int(source[0]),expected,rc);
        assert(rc==expected);return {{result.data(),size_t(rc)*4}};
    }
};
uint32_t open(World& hub){
    Request a(Op::Open);
    a.w.point({0,-10});a.w.word(1);a.w.word(1);
    a.w.real(1);a.w.word(1);a.w.word(0);a.w.real(.5f);
    a.w.real(30);a.w.real(10);a.w.real(3);a.w.real(400);a.w.real(.02f);
    return a.read(hub,1).word();
}
uint64_t body(World& hub,uint32_t world,int type,float y){
    Request a(Op::CreateBody);
    a.w.word(world);a.w.word(type);a.w.point({0,y});a.w.rotation({1,0});
    a.w.point({0,0});
    for(float value:{0.f,0.f,0.f,1.f,.05f,1.f})a.w.real(value);
    for(int flag:{0,1,1,0,1,0,1})a.w.word(flag);
    return a.read(hub,2).wide();
}
uint64_t circle(World& hub,uint64_t parent,float radius,bool trigger){
    Request a(Op::CreateShape);
    a.w.wide(parent);
    a.w.wide(1);a.w.wide(~uint64_t(0));a.w.word(0);
    a.w.material(b2DefaultSurfaceMaterial());a.w.real(1);
    a.w.word(trigger);a.w.word(1);a.w.word(!trigger);a.w.word(!trigger);
    a.w.word(0);a.w.word(0);
    a.w.word(1);a.w.word(1);a.w.word(b2_circleShape);a.w.point({0,0});a.w.real(radius);
    return a.read(hub,2).wide();
}
void step(World& hub,uint32_t world){
    Request a(Op::Step);
    a.w.word(world);a.w.real(1.f/60);a.w.word(4);a.read(hub,0);
}

// A fast body's collision threshold controls the entire sweep, even if
// its travel is shorter than one quarter of the polygon's minimum extent.
void chainSweeps(){
    for(bool back:{false,true})for(float threshold:{.0f,.1f,.5f}){
        auto worldDef=b2DefaultWorldDef();
        worldDef.gravity={0,0};
        auto world=b2CreateWorld(&worldDef);
        auto fixedDef=b2DefaultBodyDef();
        const auto ground=b2CreateBody(world,&fixedDef);
        const float sign=back?-1.f:1.f;
        const b2Vec2 vertices[]={{20*sign,0},{10*sign,0},{-10*sign,0},{-20*sign,0}};
        auto chain=b2DefaultChainDef();
        chain.points=vertices;chain.pointCount=4;chain.ghost1={30*sign,0};chain.ghost2={-30*sign,0};chain.isLoop=false;
        const auto edge=b2CreateChain(ground,&chain);
        assert(b2Chain_IsValid(edge));
        auto body=b2DefaultBodyDef();
        body.type=b2_dynamicBody;body.safetyFactor=threshold;
        body.position={0,1.08f};body.linearVelocity={0,-12};
        auto shape=b2DefaultShapeDef();
        auto box=b2MakeBox(1,1);
        auto id=b2CreateBody(world,&body);
        b2CreatePolygonShape(id,&shape,&box);
        b2World_Step(world,1.f/60,4);
        const float y=b2Body_GetPosition(id).y;
        const float expected=(back||threshold>.2f) ? .88f : 1.005f;
        assert(std::abs(y-expected)<.00001f);
        b2DestroyWorld(world);
    }
}

void polygonCases(){
    World hub;
    const b2Vec2 vertices[]={{-.001f,-.2f},{.001f,-.2f},{.001f,.2f},{-.001f,.2f}};
    Request mass(Op::GeometryMass);
    mass.w.word(b2_polygonShape);mass.w.word(4);mass.w.real(0);
    for(auto v:vertices)mass.w.point(v);
    mass.w.real(1);
    auto result=mass.read(hub,4);
    assert(std::abs(result.real()-.0008f)<1e-9f);
    auto center=result.point();
    assert(std::abs(center.x)<1e-7f&&std::abs(center.y)<1e-7f);
    Request cloud(Op::CheckedHull);
    cloud.w.word(4);cloud.w.real(0);
    for(auto v:vertices)cloud.w.point(v);
    assert(cloud.send(hub)==0);
    for(auto indices:{std::array<int,4>{0,1,1,3},{0,1,3,2},{0,3,2,1}}){
        Request bad(Op::GeometryMass);
        bad.w.word(b2_polygonShape);bad.w.word(4);bad.w.real(0);
        for(auto i:indices)bad.w.point(vertices[i]);
        bad.w.real(1);
        assert(bad.send(hub)==invalid);
    }
}

void jointCases(){
    World hub,foreign;
    const auto world=open(hub);
    const auto anchor=body(hub,world,b2_staticBody,2.f);
    const auto other=body(foreign,open(foreign),b2_dynamicBody,1);
    for(unsigned type=0;type<7;++type){
        const auto weight=body(hub,world,b2_dynamicBody,1.f);
        circle(hub,weight,.1f,false);
        Request setup(Op::CreateJoint);
        setup.w.word(world);setup.w.word(type);setup.w.wide(anchor);setup.w.wide(other);
        assert(setup.send(hub)==stale);
        Request make(Op::CreateJoint);
        make.w.word(world);make.w.word(type);make.w.wide(anchor);make.w.wide(weight);
        make.w.frame({{0,type==0?0.f:-1.f},{1,0}});
        make.w.frame({{0,0},{1,0}});
        make.w.real(FLT_MAX);make.w.real(FLT_MAX);
        make.w.real(60);make.w.real(2);make.w.word(0);
        int expected=0;
        switch(type){
            case 0: // Distance
                make.w.real(1);make.w.word(0);make.w.real(0);
                make.w.real(0);make.w.real(-2);make.w.real(2);make.w.word(0);
                make.w.real(0);make.w.real(0);make.w.word(0);
                make.w.real(0);make.w.real(2);
                expected=15;break;
            case 1: // Filter
                expected=1;break;
            case 2: // Motor
                make.w.point({0,0});make.w.real(0);make.w.real(0);
                make.w.real(0);make.w.real(0);make.w.real(0);
                make.w.real(0);make.w.real(0);make.w.real(0);
                make.w.real(0);
                expected=12;break;
            case 3: // Prismatic
                make.w.word(0);make.w.real(0);make.w.real(0);
                make.w.real(0);make.w.word(0);make.w.real(0);
                make.w.real(0);make.w.word(0);make.w.real(-2);make.w.real(2);
                expected=14;break;
            case 4: // Revolute
                make.w.word(0);make.w.real(0);make.w.real(0);
                make.w.real(0);make.w.word(0);make.w.real(0);
                make.w.real(0);make.w.word(0);make.w.real(-2);make.w.real(2);
                make.w.word(0);expected=15;break;
            case 5: // Weld
                make.w.real(0);make.w.real(0);make.w.real(0);
                make.w.real(0);
                expected=5;break;
            case 6: // Wheel
                make.w.word(0);make.w.real(0);make.w.real(0);
                make.w.word(0);make.w.real(0);make.w.real(0);
                make.w.word(0);make.w.real(-2);make.w.real(2);
                expected=11;break;
        }
        auto id=make.read(hub,2).wide();
        Request query(Op::JointData);query.w.wide(id);
        auto common=query.read(hub,18);
        assert(common.word()==type&&common.wide()==anchor&&common.wide()==weight);
        assert(query.send(foreign)==stale);
        Request invalidKey(Op::ConfigureJoint);invalidKey.w.wide(id);invalidKey.w.word(256);
        assert(invalidKey.send(hub)==unsupported);
        Request settings(Op::JointSettings);settings.w.wide(id);
        assert(settings.read(hub,expected).word()==type);
        Request joints(Op::BodyJoints);joints.w.wide(anchor);
        assert(joints.read(hub,2).wide()==id);
        if(type==0){
            Request change(Op::ConfigureJoint);change.w.wide(id);
            change.w.word(0);change.w.real(1.25f);
            change.read(hub,0);
            Request backwards(Op::ConfigureJoint);backwards.w.wide(id);
            backwards.w.word(9);backwards.w.real(3);backwards.w.real(1);
            assert(backwards.send(hub)==invalid);
            auto revised=settings.read(hub,expected);revised.word();
            assert(revised.real()==1.25f);
        }
        Request measure(Op::JointPose);measure.w.wide(id);
        for(int tick=0;tick<30;++tick){
            step(hub,world);
            auto state=measure.read(hub,5);
            for(int k=0;k<5;++k)state.real();
            assert(state.done());
        }
        if(type==0){
            auto revised=settings.read(hub,expected);
            for(int k=0;k<expected-2;k++)revised.word();
            assert(std::abs(revised.real()-1.25f)<.01f);
        }
        if(type%2){
            Request drop(Op::DestroyJoint);drop.w.wide(id);drop.read(hub,0);
            assert(query.send(hub)==stale);
        }
        Request drop(Op::DestroyBody);drop.w.wide(weight);drop.read(hub,0);
        assert(measure.send(hub)==stale&&joints.send(hub)==0);
    }
}
void workload(){
    World hub,isolated;
    const auto world=open(hub);
    const auto ground=body(hub,world,b2_staticBody,-1);
    const auto floor=circle(hub,ground,1,false);
    const auto sensor=body(hub,world,b2_staticBody,2.5f);
    circle(hub,sensor,.25f,true);
    const auto ball=body(hub,world,b2_dynamicBody,4);
    const auto shell=circle(hub,ball,.5f,false);
    {
        Request compact(Op::DrawList),expanded(Op::DrawList);
        compact.w.word(world);compact.w.word(0);
        expanded.w.word(world);expanded.w.word(1);
        auto list=compact.read(hub,3),boxes=expanded.read(hub,15);
        bool seen[4]={};
        for(int i=0;i<3;++i){
            auto index=list.word();
            assert(index>0&&index<4&&!seen[index]);
            seen[index]=true;
            assert(boxes.word()==index);
            const auto low=boxes.point(),high=boxes.point();
            const float center=index==1?-1.f:index==2?2.5f:4.f;
            const float radius=index==1?1.f:index==2?.25f:.5f;
            assert(low.x<=-radius&&high.x>=radius&&low.y<=center-radius&&high.y>=center+radius);
            if(i==2)assert(index==3); // dynamic tree follows both static proxies
        }
        assert(boxes.done()&&list.done());
        expanded.w.word(7);assert(expanded.send(hub)==malformed);
        Request bad(Op::DrawList);bad.w.word(world);bad.w.word(2);
        assert(bad.send(hub)==malformed);
    }
    Request pose(Op::BodyPose);pose.w.wide(ball);
    assert(pose.send(isolated)==stale);
    auto state=pose.read(hub,9);
    assert(state.point().y==4.f);
    Request weight(Op::BodyMass);weight.w.wide(ball);
    assert(std::abs(weight.read(hub,9).real()-.78539816f)<1e-5f);
    Request filter(Op::ShapeInfo);filter.w.wide(shell);
    auto info=filter.read(hub,20);
    assert(info.word()==b2_circleShape&&info.wide()==ball&&info.wide()==1&&info.wide()==~uint64_t(0));
    Request bad(Op::BodyTransform);bad.w.wide(ball);bad.w.point({5,9});
    assert(bad.send(hub)==invalid);
    bad.w.rotation({1,0});bad.w.word(77);
    assert(bad.send(hub)==invalid);
    Request speed(Op::Velocity);speed.w.wide(ball);speed.w.point({0,std::numeric_limits<float>::quiet_NaN()});
    assert(speed.send(hub)==invalid&&pose.read(hub,9).point().y==4);
    unsigned begin=0,end=0,touches=0,impacts=0;
    Request crossing(Op::Sensors);crossing.w.word(world);
    Request contacts(Op::Contacts);contacts.w.word(world);
    Request hits(Op::Impacts);hits.w.word(world);
    for(int i=0;i<160;i++){
        step(hub,world);
        int n=crossing.send(hub);
        assert(n>=0&&n%5==0);
        Input read{crossing.result};
        for(int k=0;k<n;k+=5){
            if(read.flag())begin++;else end++;
            read.wide();assert(read.wide()==shell);
        }
        int ne=contacts.send(hub),nh=hits.send(hub);
        assert(ne>=0&&ne%8==0&&nh>=0&&nh%12==0);
        touches+=ne/8;impacts+=nh/12;
    }
    assert(begin==1&&end==1&&touches>=1&&impacts>=1);
    assert(std::abs(pose.read(hub,9).point().y-.5f)<.01f);
    Request list(Op::BodyContacts);list.w.wide(ball);
    assert(list.send(hub)==27);
    Request ray(Op::CastRay);ray.w.word(world);ray.w.wide(~uint64_t(0));ray.w.wide(~uint64_t(0));
    ray.w.point({0,6});ray.w.point({0,-12});
    auto result=ray.read(hub,21);
    bool seen=false;
    for(int i=0;i<3;i++){
        auto id=result.wide();
        auto hit=result.point();result.point();auto fraction=result.real();
        assert(fraction>0&&fraction<1);
        if(id==floor){seen=true;assert(std::abs(hit.y)<.001f);}
    }
    assert(seen);
    Request kick(Op::CenterImpulse);kick.w.wide(ball);kick.w.point({2,3});kick.w.word(1);kick.read(hub,0);
    step(hub,world);
    assert(pose.read(hub,9).point().x>.01f);
    Request destroy(Op::DestroyBody);destroy.w.wide(ball);destroy.read(hub,0);
    assert(pose.send(hub)==stale&&filter.send(hub)==stale);
    const auto next=body(hub,world,b2_dynamicBody,6);
    assert(next!=ball&&pose.send(hub)==stale);
    Request close(Op::Close);close.w.word(world);close.read(hub,0);
    assert(close.send(hub)==stale);
}
}
int main(){
    workload();
    jointCases();
    polygonCases();
    chainSweeps();
    // Unload must release worlds even when a game exits without Destroy.
    for(int i=0;i<2*B2_MAX_WORLDS;i++){World w;assert(open(w));}
    std::puts("Falling body, filtered query, impulse, sensor pair, contact manifold, lifetime and isolation passed");
}
