#pragma once
#include <algorithm>
#include <array>
#include <cmath>
#include <cstdint>
#include <cstring>
#include <span>
#include <memory>
#include <new>

namespace ps {
using Bytes = std::span<uint8_t>;
// Use the platform's single-precision libm at the same boundaries as
// native animation math. A one-ulp change in a joint's interpolation can
// affect a subsequent equality test. The JS path has the same formula.
inline bool arc(Bytes input,Bytes output) {
    if(input.size()==24&&output.size()>=12) {
        // Inverse ZXY. JS supplies the five operands, including its
        // selected pole branch. Only evaluate the float transcendentals.
        float a[6];
        std::memcpy(a,input.data(),24);
        for(float x:a)if(!std::isfinite(x))return false;
        if(a[0]!=3||std::abs(a[1])>1)return false;
        const float result[]={std::asin(a[1]),std::atan2(a[2],a[3]),std::atan2(a[4],a[5])};
        std::memcpy(output.data(),result,12);
        return true;
    }
    if(input.size()==16&&output.size()>=24) {
        float a[4],result[6];
        std::memcpy(a,input.data(),16);
        if(a[0]!=4)return false;
        for(unsigned i=0;i<3;++i) {
            if(!std::isfinite(a[i+1]))return false;
            result[i]=std::sin(a[i+1]);
            result[i+3]=std::cos(a[i+1]);
        }
        std::memcpy(output.data(),result,24);
        return true;
    }
    if(input.size()!=12 || output.size()<12)return false;
    float args[3],result[3]={};
    std::memcpy(args,input.data(),12);
    const auto [kind,value,t]=args;
    if(!std::isfinite(value)||!std::isfinite(t))return false;
    if(kind==0) {
        result[0]=std::sin(value);
        result[1]=std::cos(value);
    } else if(kind==1) {
        if(value<0||value>=1)return false;
        const float angle=std::acos(value);
        result[0]=std::sin((1-t)*angle);
        result[1]=std::sin(t*angle);
        result[2]=1/std::sin(angle);
    } else if(kind==2) {
        if(value< -1||value>1)return false;
        const float angle=t*std::acos(value);
        result[0]=std::sin(angle);
        result[1]=std::cos(angle);
    } else return false;
    for(const float v:result)if(!std::isfinite(v))return false;
    std::memcpy(output.data(),result,12);
    return true;
}

// Little-endian, independent of float alignment. The first 40 bytes encode
// XYZUV minima and spans. Vertex records contain 3xU16, 3xI8, pad, 2xU16.
inline bool unpack(Bytes input, Bytes output) {
    if (input.size()<54 || (input.size()-40)%14 != 0) return false;
    const auto count=(input.size()-40)/14;
    if(count>65535 || output.size()!=count*32 || output.data()==input.data()) return false;
    float limits[10];
    std::memcpy(limits,input.data(),40);
    for(float x:limits) if(!std::isfinite(x) || std::abs(x)>1e8f) return false;
    for(int i=5;i<10;i++) if(limits[i]<0) return false;
    for(size_t i=0;i<count;i++) {
        const uint8_t *p=input.data()+40+i*14;
        auto v=[&](int index,int offset) {
            return limits[index]+limits[index+5]*((p[offset]+256*p[offset+1])/65535.f);
        };
        auto n=[&](int offset) { return std::max(-1.f,static_cast<int8_t>(p[offset])/127.f); };
        // Convert Unity's +Z forward to the Lens camera's -Z forward.
        const float floats[]={v(0,0),v(1,2),-v(2,4),n(6),n(7),-n(8),v(3,10),v(4,12)};
        std::memcpy(output.data()+32*i,floats,32);
    }
    return true;
}

// The ABI returns unsigned 16-bit indices, including index 65,535. Inputs
// are packed min xyz, max xyz and a moving flag. Never narrow a count or the
// end sentinel to an index. Large scenes use temporary heap storage.
constexpr size_t shapeLimit = 65536;
inline int pairs(Bytes input, Bytes output) {
    struct Bounds { float lo[3],hi[3],moving; };
    struct Item { Bounds b; uint32_t next; uint16_t index; };
    static_assert(sizeof(Bounds)==28);
    if(input.size()%sizeof(Bounds) || input.size()>sizeof(Bounds)*shapeLimit ||
       output.size()%4 || output.data()==input.data())return -1;
    const size_t count=input.size()/sizeof(Bounds);
    if(!count)return 0;
    std::array<Item,256> small;
    std::unique_ptr<Item[]> heap;
    if(count>small.size()){
        heap.reset(new(std::nothrow) Item[count]);
        if(!heap)return -3;
    }
    auto* order=heap?heap.get():small.data();
    double width[3]={},lo[3]={},hi[3]={};
    bool active=false;
    for(size_t i=0;i<count;++i) {
        auto& b=order[i].b;
        std::memcpy(&b,input.data()+i*sizeof(Bounds),sizeof(Bounds));
        order[i].index=static_cast<uint16_t>(i);
        order[i].next=0;
        if(!std::isfinite(b.moving))return -1;
        active |= b.moving!=0;
        for(int k=0;k<3;++k){
            if(!std::isfinite(b.lo[k])||!std::isfinite(b.hi[k])||b.lo[k]>b.hi[k])return -1;
            const double mid=double(b.lo[k])+b.hi[k];
            if(i==0 || mid<lo[k])lo[k]=mid;
            if(i==0 || mid>hi[k])hi[k]=mid;
            width[k]+=double(b.hi[k])-b.lo[k];
        }
    }
    if(!active)return 0;
    // Prefer a well-separated axis even for vertical or side-scrolling levels.
    int axis=0;
    double best=0;
    for(int k=0;k<3;++k){
        double score=(hi[k]-lo[k])/std::max(width[k],1e-30);
        if(score>best){best=score;axis=k;}
    }
    const int u=(axis+1)%3,v=(axis+2)%3;
    std::sort(order,order+count,[axis](const Item& a,const Item& b){
        return a.b.lo[axis]==b.b.lo[axis]?a.index<b.index:a.b.lo[axis]<b.b.lo[axis];
    });
    // Jump between moving shapes when the first participant is static.
    uint32_t next=static_cast<uint32_t>(count);
    for(size_t i=count;i-->0;){
        order[i].next=next;
        if(order[i].b.moving)next=static_cast<uint32_t>(i);
    }
    size_t used=0;
    for(size_t i=0;i<count;++i) {
        const auto& a=order[i].b;
        for(size_t j=a.moving?i+1:order[i].next;j<count;j=a.moving?j+1:order[j].next) {
            const auto& b=order[j].b;
            if(b.lo[axis]>a.hi[axis])break;
            if(a.lo[u]>b.hi[u]||a.hi[u]<b.lo[u]||a.lo[v]>b.hi[v]||a.hi[v]<b.lo[v])continue;
            if(used+4>output.size())return -2;
            const uint16_t pair[]={std::min(order[i].index,order[j].index),std::max(order[i].index,order[j].index)};
            std::memcpy(output.data()+used,pair,4);
            used+=4;
        }
    }
    return static_cast<int>(used/4);
}
}
