#pragma once
#include <algorithm>
#include <array>
#include <cmath>
#include <cstdint>
#include <cstring>
#include <span>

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

// Sweep AABBs by x, excluding pairs in which neither participant moves.
// Each entry is min xyz, max xyz and a movable flag. The caller owns all memory.
inline int pairs(Bytes input, Bytes output) {
    if(input.size()%28 || input.size()>28*1024 || output.size()%4 || output.data()==input.data()) return -1;
    const size_t count=input.size()/28;
    struct Box { float lo[3], hi[3], moving; };
    static_assert(sizeof(Box)==28);
    std::array<Box,1024> boxes;
    std::array<uint16_t,1024> order;
    if(!count) return 0;
    std::memcpy(boxes.data(),input.data(),input.size());
    for(size_t i=0;i<count;i++) {
        order[i]=i;
        for(int j=0;j<3;j++) if(!std::isfinite(boxes[i].lo[j]) || !std::isfinite(boxes[i].hi[j]) || boxes[i].lo[j]>boxes[i].hi[j]) return -1;
    }
    std::sort(order.begin(),order.begin()+count,[&](int i,int j) {
        return boxes[i].lo[0]==boxes[j].lo[0]?i<j:boxes[i].lo[0]<boxes[j].lo[0];
    });
    size_t used=0;
    for(size_t i=0;i<count;i++) {
        const auto& a=boxes[order[i]];
        for(size_t j=i+1;j<count;j++) {
            const auto& b=boxes[order[j]];
            if(b.lo[0]>a.hi[0]) break;
            if(!(a.moving||b.moving) || a.lo[1]>b.hi[1] || a.hi[1]<b.lo[1] || a.lo[2]>b.hi[2] || a.hi[2]<b.lo[2]) continue;
            if(used+4>output.size()) return -2;
            const uint16_t pair[]={std::min(order[i],order[j]),std::max(order[i],order[j])};
            std::memcpy(output.data()+used,pair,4);
            used+=4;
        }
    }
    return static_cast<int>(used/4);
}
}
