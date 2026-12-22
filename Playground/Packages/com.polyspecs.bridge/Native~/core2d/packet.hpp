#pragma once

#include <box2d/box2d.h>
#include <box2d/math_functions.h>
#include <cmath>
#include <cstdint>
#include <cstring>
#include <span>
#include <cfloat>

namespace ps::core2d {
// IDs use the public Box2D store/load functions. Never expose pointers,
// depend on native struct padding or pass a 64-bit handle through a double.
// Variable-length query results report their required size before writing.
enum Error { malformed=-1, stale=-2, invalid=-3, capacity=-4, unsupported=-5 };
struct Input {
    std::span<const uint8_t> data;
    bool good=true;
    uint32_t word(){
        if(data.size()<4){good=false;return 0;}
        uint32_t value;std::memcpy(&value,data.data(),4);data=data.subspan(4);
        return value;
    }
    uint64_t wide(){uint64_t hi=word();return (hi<<32)|word();}
    bool flag(){auto x=word();if(x>1)good=false;return x!=0;}
    float real(float minimum=-1e14f,float maximum=1e14f){
        auto bits=word();float x;std::memcpy(&x,&bits,4);
        if(!std::isfinite(x)||x<minimum||x>maximum){good=false;return 0;}
        return x;
    }
    float scalar(){return real();}
    float natural(){return real(0);}
    float positive(){return real(1e-12f);}
    float full(){return real(-FLT_MAX,FLT_MAX);}
    float magnitude(){return real(0,FLT_MAX);}
    b2Transform frame(){return {point(),rotation()};}
    b2Vec2 point(){return {real(-1e7f,1e7f),real(-1e7f,1e7f)};}
    b2Rot rotation(){
        b2Rot a={real(-1.001f,1.001f),real(-1.001f,1.001f)};
        if(!b2IsNormalizedRot(a))good=false;
        return a;
    }
    b2MotionLocks locks(){
        const auto bits=word();
        if(bits>7)good=false;
        return {(bits&1)!=0,(bits&2)!=0,(bits&4)!=0};
    }
    b2Filter filter(){
        b2Filter f{};
        f.categoryBits=wide();f.maskBits=wide();f.groupIndex=static_cast<int32_t>(word());
        return f;
    }
    b2SurfaceMaterial material(){
        auto m=b2DefaultSurfaceMaterial();
        m.friction=real(0);m.restitution=real(0);
        m.rollingResistance=real(0);m.tangentSpeed=real();
        m.userMaterialId=wide();m.customColor=word();
        const auto a=uint32_t(m.userMaterialId),b=uint32_t(m.userMaterialId>>32);
        if((a&7u)>4||(b&7u)>4||((a|b)>>19)!=0)good=false;
        return m;
    }
    bool done() const {return good&&data.empty();}
};

struct Output {
    std::span<uint8_t> data;
    int count=0;
    void word(uint32_t value){
        if(data.size()>=4){
            std::memcpy(data.data(),&value,4);
            data=data.subspan(4);
        }
        ++count;
    }
    void real(float x){uint32_t v;std::memcpy(&v,&x,4);word(v);}
    void wide(uint64_t bits){word(bits>>32);word(static_cast<uint32_t>(bits));}
    void point(b2Vec2 a){real(a.x);real(a.y);}
    void rotation(b2Rot a){real(a.c);real(a.s);}
    void frame(b2Transform t){point(t.p);rotation(t.q);}
    void box(b2AABB a){point(a.lowerBound);point(a.upperBound);}
    void mass(b2MassData m){real(m.mass);point(m.center);real(m.rotationalInertia);}
    void material(b2SurfaceMaterial m){
        real(m.friction);real(m.restitution);real(m.rollingResistance);
        real(m.tangentSpeed);wide(m.userMaterialId);word(m.customColor);
    }
    void body(b2BodyId id){wide(b2StoreBodyId(id));}
    void shape(b2ShapeId id){wide(b2StoreShapeId(id));}
    void joint(b2JointId id){wide(b2StoreJointId(id));}
};
}
