#include "planar.hpp"
#include <box2d/box2d.h>
#include <box2d/b2_distance.h>
#include <cassert>
#include <array>
#include <cmath>
#include <iostream>
#include <vector>
#include <cstring>
using List=std::vector<double>;
using Bytes=std::span<uint8_t>;
using ps::planar::World;
template<typename T> Bytes bytes(std::vector<T>& p){return {reinterpret_cast<uint8_t*>(p.data()),p.size()*sizeof(T)};}
List settings(){return {3,0,0,.02,0,-9.81,8,3,1,1,.2,.75,.2,100,6.2831853,.01,.0349,.5,1,0,.14};}
void actor(List& p,int id,int type,double x,double y,int count=1){
    p[2]++;
    p.insert(p.end(),{double(id),double(type|36),x,y,0,0,0,0,0,0,0,1,0,0,1,0,0,.16666666666666666,double(count),double(id)});
}
void box(List& p,int id,double x,double y,bool sensor=false,int mask=-1){
    p.insert(p.end(),{double(id),0,double(mask),0,0,0,1,4,double(sensor),1,.4,0,1,.01,double(id),0,-1,0,4,-1,-1,-x,-y,x,-y,x,y,-x,y});
}
int run(World& w,List& input,std::vector<float>& result){
    input[1]=double(input.size());
    return w.execute(bytes(input),bytes(result));
}
// Cross-check actual Box2D contact dispatch with a separate GJK query.
// Include both argument orders for round-on-round pairs, exercise surface
// normals, contact ids and transformed world points as well as overlap.
void capsules(){
    uint32_t seed=132208;
    auto rnd=[&](){seed=seed*1664525u+1013904223u;return float(seed>>8)*(1.f/16777216.f);};
    auto xf=[&](){
        b2Transform t;
        const float x=rnd()*2-1,y=rnd()*2-1;
        t.Set({x,y},rnd()*2*b2_pi);
        return t;
    };
    auto capsule=[&](){
        b2CircleShape c;
        c.polyCapsule=true;
        c.polyAxis[0].Set(-rnd(),0);c.polyAxis[1].Set(rnd(),0);
        c.m_radius=rnd()*.45f+.01f;
        c.m_p=.5f*(c.polyAxis[0]+c.polyAxis[1]);
        return c;
    };
    for(int shape=0;shape<5;shape++){
        int matched=0,hit=0;
        for(int i=0;i<20000;i++){
            auto cap=capsule(),ball=capsule();
            b2EdgeShape edge;
            b2PolygonShape polygon;
            b2Shape* a=&ball;
            if(shape==0){
                ball.polyCapsule=false;
                ball.m_p.Set(.041f,.022f);ball.m_radius=rnd()*.55f+.01f;
                if(i%2)std::swap(ball,cap);
            }else if(shape==2){
                const float lo=-rnd(),hi=rnd();
                edge.SetTwoSided({lo,0},{hi,0});
                a=&edge;
            }else if(shape==3){
                const float w=rnd()*.6f+.05f,h=rnd()*.6f+.05f;
                polygon.SetAsBox(w,h);a=&polygon;
            }else if(shape==4){
                b2Vec2 hull[]={{0,-.4f},{.5f,-.3f},{.7f,.1f},{.4f,.3f},{-.2f,.12f}};
                polygon.Set(hull,5);a=&polygon;
            }
            const auto x=xf(),y=xf();
            b2DistanceInput input{};
            input.proxyA.Set(a,0);input.proxyB.Set(&cap,0);
            input.transformA=x;input.transformB=y;input.useRadii=false;
            b2SimplexCache cache{};
            b2DistanceOutput out{};
            b2Distance(&out,&cache,&input);
            b2Manifold m{};
            if(shape==2)b2CollideEdgeAndCircle(&m,&edge,x,&cap,y);
            else if(shape>2)b2CollidePolygonAndCircle(&m,&polygon,x,&cap,y);
            else b2CollideCircles(&m,&ball,x,&cap,y);
            const float gap=out.distance-(a->m_radius+cap.m_radius);
            if((m.pointCount>0)==(gap<=0))matched++;
            else std::cerr<<"Shape "<<shape<<", case "<<i<<", gap "<<gap<<" count "<<m.pointCount<<"\n";
            if(!m.pointCount)continue;
            ++hit;
            assert(m.pointCount<=2);
            if(m.pointCount==2)assert(m.points[0].id.key!=m.points[1].id.key);
            b2WorldManifold ws{};
            ws.Initialize(&m,x,a->m_radius,y,cap.m_radius);
            assert(std::abs(ws.normal.Length()-1)<1e-5);
            for(int j=0;j<m.pointCount;j++)assert(ws.points[j].IsValid()&&ws.separations[j]<1e-5f);
        }
        assert(hit>5000&&hit<15000);
        assert(matched==20000);
    }
}
int main(){
    capsules();
    std::vector<float> sink(1024,0);
    List initial=settings();
    actor(initial,1,0,0,-.5);
    box(initial,1,4,.5);
    actor(initial,2,2,0,.49);
    box(initial,2,.5,.5);
    World w;
    const int words=run(w,initial,sink);
    assert(words==37&&sink[0]==2&&sink[1]==1&&sink[10]>.49);
    assert(std::abs(sink[19])>.99&&sink[22]==2);
    assert(sink[25]<0&&sink[28]+sink[35]>0);
    auto saved=sink;
    // Removal order is a transaction, even when the bad field is later
    // in the same packet. Replaying the previous world must still work.
    for(int fields=0;fields<2;fields++){
        World pool;
        List before=initial;
        std::vector<float> out(256);
        assert(run(pool,before,out)==37);
        auto discard=settings();discard[0]=7+fields;
        discard.insert(discard.end(),{0,2,2,1});
        if(fields)discard.insert(discard.end(),{0,0});
        for(double invalid:{-1.,0.,1.,2.5,53.,16777216.}){
            auto bad=discard;bad[23]=invalid;
            assert(run(pool,bad,out)<0);
        }
        for(size_t end=21;end<discard.size();end++){
            List partial(discard.begin(),discard.begin()+end);
            assert(run(pool,partial,out)<0);
        }
        auto bad=discard;bad.push_back(1);
        assert(run(pool,bad,out)<0);
        List keep=settings();keep[0]=discard[0];
        actor(keep,1,0,0,-.5,-1);
        keep.insert(keep.end(),discard.begin()+21,discard.end());
        assert(run(pool,keep,out)<0);
        assert(run(pool,discard,out)==2&&out[0]==0);
        assert(run(pool,discard,out)<0);
        assert(run(pool,before,out)==37);
    }
    // The threshold only suppresses shallow continuous contacts. They
    // stay visible to callbacks, with a signed manifold size, no impulse
    // and no change of velocity. Exercise both layouts and recovery.
    for(int fields=0;fields<2;fields++)for(int bullet=0;bullet<2;bullet++){
        World pass;
        List packet=settings();
        packet[0]=5+fields;packet[5]=0;
        actor(packet,1,0,0,0);box(packet,1,.5,.5);
        const int move=int(packet.size());
        actor(packet,2,2+8*bullet,0,1.006);box(packet,2,.5,.5);
        packet[move+6]=-.75;
        const int depth=int(packet.size());
        packet.push_back(.03);
        if(fields)packet.insert(packet.end(),{0,0});
        std::vector<float> out(64,0);
        for(double invalid : {-1.,1.01,double(NAN),double(INFINITY)}){
            auto bad=packet;
            bad[depth]=invalid;
            assert(run(pass,bad,out)<0);
        }
        for(int i=depth;i<int(packet.size());i++){
            List shortPacket(packet.begin(),packet.begin()+i);
            assert(run(pass,shortPacket,out)<0);
        }
        assert(run(pass,packet,out)==37+fields*2);
        assert(out[22]==(bullet?-2:2));
        if(bullet){
            assert(std::abs(out[10]-.991)<1e-5&&std::abs(out[13]+.75)<1e-5);
            assert(out[28+2*fields]==0&&out[35+2*fields]==0);
        }
        packet[depth]=0;
        assert(run(pass,packet,out)==37+fields*2);
        assert(out[22]==2&&out[10]>.991&&out[13]>-.01);
    }
    World retry;
    std::vector<float> limited(1,-1);
    assert(run(retry,initial,limited)==words&&limited[0]==-1);
    assert(retry.execute({},bytes(sink))==words&&sink==saved);
    List next=settings();
    actor(next,2,2,0,2,-1);
    assert(run(retry,next,sink)==9&&sink[3]<2&&sink[3]>1.99);
    for(int i=0;i<4;i++){
        World pass;
        List input=settings();
        actor(input,1,0,0,0);box(input,1,2,.5);
        actor(input,2,2,0,.49);box(input,2,.5,.5,true);
        if(i&1)input[21+20+2]=0;
        if(i&2)input[21+20+3]=1;
        int n=run(pass,input,sink);
        assert(n==(i==1?16:23)&&sink[10]<.49);
        if(n==23)assert(sink[22]==0);
    }
    // Block Y motion from contacts on either side of a pair while keeping
    // contact reporting. The layer mask must include bit 31 independently.
    for(int i=0;i<5;i++){
        World pass;
        auto input=initial;
        const int ground=21+20,box=ground+21+8+20;
        input[box+1]=31;
        if(i==0)input[ground+19]=2147483647;
        if(i==1)input[box+20]=0;
        if(i==2)input[box-20+1]+=128;
        if(i==3)input[ground+19]=-2147483648.;
        if(i==4)input[box-20+1]+=64;
        assert(run(pass,input,sink)==words&&sink[1]==1);
        assert((i<3?sink[10]<.49:sink[10]>.49)&&sink[28]+sink[35]>0);
    }
    // Toggle an active collider pair and a force mask without removing
    // either actor, then pass a malformed metadata row. Verify recovery.
    {
        World pass;
        assert(run(pass,initial,sink)==words);
        auto same=settings();
        actor(same,1,0,0,-.5,-1);actor(same,2,2,0,.49,-1);
        auto ignored=same;ignored.insert(ignored.end(),{1,0,2,1});
        assert(run(pass,ignored,sink)==16&&sink[1]==0);
        assert(run(pass,same,sink)==16&&sink[1]==0);
        auto masks=same;
        masks.insert(masks.end(),{0,1,2,-1,0,0,0,-1,0,1,4,.45,0});
        assert(run(pass,masks,sink)==words&&sink[10]<.49);
        masks[masks.size()-5]=-1;
        assert(run(pass,masks,sink)==words&&sink[10]>.49);
        masks.pop_back();
        assert(run(pass,masks,sink)<0);
        ignored.back()=2;
        assert(run(pass,ignored,sink)<0);
        assert(run(pass,same,sink)==words&&sink[10]>.49);
    }
    // Effector contacts return the corrected lever arm *and* the
    // pre-solve callback point. A masked-off rule must leave the material.
    {
        auto packet=initial;
        packet[0]=4;
        packet.insert(packet.end(),{0,1,1,1,-1,1,0,1,0,0,-1});

        World pass;
        assert(run(pass,packet,sink)==words+2&&sink[20]==0&&sink[22]==2);
        assert(std::abs(sink[24]-sink[26])>1e-6f);
        packet=settings();packet[0]=4;
        actor(packet,1,0,0,-.5,-1);actor(packet,2,2,0,.49,-1);
        const int block=int(packet.size());
        packet.insert(packet.end(),{0,1,1,1,0,1,0,1,0,0,-1});
        assert(run(pass,packet,sink)==words+2&&sink[20]>.39f);
        packet[block+4]=-1;packet[block+5]=6;
        packet[block+7]=-1;
        assert(run(pass,packet,sink)==16&&sink[1]==0);
        packet[block+7]=1;
        assert(run(pass,packet,sink)==16&&sink[1]==0);
        // Passing through must be forgotten after separation, even on
        // reuse of the same small-block contact allocation.
        auto apart=packet;
        apart[21+20+3]=3;
        assert(run(pass,apart,sink)==16);
        assert(run(pass,packet,sink)==words+2&&sink[1]==1);
        for(int i=block;i<int(packet.size());i++){
            auto bad=packet;
            bad[i]=NAN;
            assert(run(pass,bad,sink)<0);
            List shortPacket(packet.begin(),packet.begin()+i);
            assert(run(pass,shortPacket,sink)<0);
        }
        assert(run(pass,packet,sink)==words+2);
    }
    // One flush cannot buffer these 33,153 pairs. Verify each one is
    // delivered exactly once across flushes, including the final tail.
    {
        World dense;
        auto packet=settings();
        constexpr int count=258, pairs=count*(count-1)/2;
        for(int i=1;i<=count;i++){actor(packet,i,2,0,0);box(packet,i,.1,.1,true);}
        std::vector<float> out(2+count*7+pairs*7,0);
        assert(run(dense,packet,out)==int(out.size())&&out[1]==pairs);
        std::vector<bool> seen(count*count,false);
        for(int i=2+count*7;i<int(out.size());i+=7){
            int a=int(out[i])-1,b=int(out[i+1])-1;
            if(a>b)std::swap(a,b);
            assert(0<=a&&a<b&&b<count&&!seen[a*count+b]);
            seen[a*count+b]=true;
        }
    }
    // A bad packet must not drop bodies or partially change the next solve.
    for(size_t i=0;i<initial.size();i++){
        List cut(initial.begin(),initial.begin()+i);
        if(!cut.empty())assert(w.execute(bytes(cut),bytes(sink))<0);
        List bad=initial;
        bad[i]=NAN;
        assert(w.execute(bytes(bad),bytes(sink))<0);
    }
    List flat=initial;
    flat[21+20+21]=4;
    assert(run(w,flat,sink)<0);
    assert(run(w,next,sink)==9&&sink[3]<2);
    List empty=settings();
    assert(run(w,empty,sink)==2);
    assert(run(w,next,sink)<0);
    std::cout<<"Planar packet, falling body, contacts, filters, sensors, short buffer and recovery checks passed\n";
}
