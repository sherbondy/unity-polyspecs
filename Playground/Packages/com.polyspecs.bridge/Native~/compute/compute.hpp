#pragma once
#include <array>
#include <algorithm>
#include <cstdint>
#include <cstring>
#include <memory>
#include <span>
#include <stdexcept>
#include <string>
#include <vector>

namespace ps::gpu {
using Bytes=std::span<uint8_t>;
inline void check(bool valid,const char* message){
    if(!valid)throw std::runtime_error(message);
}
constexpr uint32_t Uniform=0,Read=1,Write=2,Sample=3,Image=4,Sampler=5;
constexpr uint32_t MaxSlots=48;
constexpr size_t Limit=16u*1024*1024;
struct Slot {
    uint32_t kind,binding,metal,format,width,height,depth,flags;
    bool texture()const{return kind==Sample||kind==Image;}
    bool writable()const{return kind==Write||kind==Image;}
    // Storage bytes for one pixel, shared by the Metal and Vulkan paths.
    size_t pixelBytes() const{
        constexpr uint8_t bytes[]={0,4,16,8,4,8,4,2,1,2,4,16,4,16,4,2,4,8};
        check(format&&format<std::size(bytes),"Unsupported image storage");
        return bytes[format];
    }
};
static_assert(sizeof(Slot)==32);
struct Info {
    uint32_t version,count,sizes,reserved;
    uint32_t groups[3],threads[3];
    char entry[256];
};
static_assert(sizeof(Info)==296);

struct Dispatch {
    Info info;
    std::array<Slot,MaxSlots> slots{};
    std::span<Bytes> data;
    Bytes code;
    Dispatch(Bytes header,Bytes module,std::span<Bytes> resources):data(resources),code(module){
        check(header.size()>=sizeof(Info),"Incomplete kernel descriptor");
        std::memcpy(&info,header.data(),sizeof(Info));
        check(info.version==1&&info.count==data.size()&&info.count<=MaxSlots&&
            header.size()==sizeof(Info)+sizeof(Slot)*info.count,"Invalid kernel descriptor");
        check(!code.empty()&&code.size()<=2u*1024*1024&&info.entry[0]&&info.entry[255]==0,"Invalid kernel module");
        uint64_t count=1,threads=1;
        for(int i=0;i<3;i++){
            check(info.groups[i]&&info.groups[i]<=65535&&info.threads[i]&&info.threads[i]<=1024,"Invalid dispatch size");
            count*=info.groups[i];threads*=info.threads[i];
        }
        check(threads<=1024&&threads*count<=16777216,"Kernel invocation budget exceeded");
        std::memcpy(slots.data(),header.data()+sizeof(Info),sizeof(Slot)*info.count);
        size_t total=0;
        for(uint32_t i=0;i<info.count;i++){
            auto& s=slots[i];
            check(s.kind<=Sampler&&s.binding<1024&&s.metal<(s.kind==Sampler?16:s.texture()?24:30),
                  "Invalid resource binding");
            for(uint32_t j=0;j<i;j++)check(s.binding!=slots[j].binding,"Repeated kernel binding");
            auto n=data[i].size();
            check(n>0&&n<=Limit&&total<=Limit-n,"Dispatch storage exceeds 16 MiB");
            total+=n;
            if(s.texture()){
                check(s.width&&s.height&&s.depth&&s.width<=4096&&s.height<=4096&&s.depth<=256,"Invalid texture dimensions");
                check(s.flags<=2&&(s.flags||s.depth==1),"Invalid texture shape");
                check(s.pixelBytes()*s.width*s.height*s.depth==n,"Image byte count disagrees with storage");
            }else if(s.kind!=Sampler){
                check(n%4==0&&(s.kind==Uniform?n<=65536:s.format>0&&n%s.format==0),"Invalid compute buffer size or stride");
            }
        }
    }
};
struct Device {
    virtual ~Device()=default;
    virtual void run(Dispatch&)=0;
};
std::unique_ptr<Device> open();
}
