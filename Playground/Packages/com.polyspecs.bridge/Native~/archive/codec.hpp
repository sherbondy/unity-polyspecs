#pragma once
#include <cstdint>
#include <cstdlib>
#include <cstring>
#include <span>
#include "LzmaDec.h"
#include "lz4.h"
#include "SpookyV2.h"

namespace ps::archive {
using Bytes=std::span<uint8_t>;
constexpr size_t limit=32u*1024*1024;
inline bool valid(Bytes src,Bytes dst) noexcept {
    if(src.size()>limit||dst.size()>limit)return false;
    auto a=reinterpret_cast<uintptr_t>(src.data()),b=reinterpret_cast<uintptr_t>(dst.data());
    return src.empty()||dst.empty()||(a<=b?b-a>=src.size():a-b>=dst.size());
}
inline int lz4(Bytes src,Bytes dst) noexcept {
    if(!valid(src,dst)||src.empty()||dst.empty())return -1;
    int n=LZ4_decompress_safe(reinterpret_cast<const char*>(src.data()),reinterpret_cast<char*>(dst.data()),
        int(src.size()),int(dst.size()));
    return n==int(dst.size())?n:-1;
}
inline int pack(Bytes src,Bytes dst) noexcept {
    if(!valid(src,dst)||src.empty()||dst.empty())return -1;
    auto n=LZ4_compress_default(reinterpret_cast<const char*>(src.data()),reinterpret_cast<char*>(dst.data()),
        int(src.size()),int(dst.size()));
    return n>0?n:-1;
}
inline int lzma(Bytes src,Bytes dst) noexcept {
    if(!valid(src,dst)||src.size()<=LZMA_PROPS_SIZE||dst.empty())return -1;
    // Decode a raw Unity block. The caller owns the dictionary (the
    // bounded destination). Reject oversized probability tables and
    // partial streams, including inputs with a truncated range coder.
    const ISzAlloc alloc{
        [](ISzAllocPtr,size_t size)->void*{return size<=4*1024*1024?std::malloc(size):nullptr;},
        [](ISzAllocPtr,void* p){std::free(p);}
    };
    size_t bytes=src.size()-LZMA_PROPS_SIZE,size=dst.size();
    ELzmaStatus status=LZMA_STATUS_NOT_SPECIFIED;
    const auto result=LzmaDecode(dst.data(),&size,src.data()+LZMA_PROPS_SIZE,&bytes,src.data(),
        LZMA_PROPS_SIZE,LZMA_FINISH_END,&status,&alloc);
    if(result!=SZ_OK||size!=dst.size()||bytes+LZMA_PROPS_SIZE!=src.size()||
        (status!=LZMA_STATUS_FINISHED_WITH_MARK&&status!=LZMA_STATUS_MAYBE_FINISHED_WITHOUT_MARK))return -1;
    return int(size);
}
inline int hash(Bytes src,Bytes dst) noexcept {
    if(!valid(src,dst)||dst.size()!=16)return -1;
    uint64 first,second;
    std::memcpy(&first,dst.data(),8);
    std::memcpy(&second,dst.data()+8,8);
    uint64_t empty=0;
    const void* p=src.empty()?static_cast<void*>(&empty):src.data();
    SpookyHash::Hash128(p,src.size(),&first,&second);
    std::memcpy(dst.data(),&first,8);
    std::memcpy(dst.data()+8,&second,8);
    return 16;
}
inline int crc(Bytes src,Bytes dst) noexcept {
    if(!valid(src,dst)||dst.size()!=4)return -1;
    static constexpr uint32_t table[16]={
        0,0x1db71064,0x3b6e20c8,0x26d930ac,0x76dc4190,0x6b6b51f4,0x4db26158,0x5005713c,
        0xedb88320,0xf00f9344,0xd6d6a3e8,0xcb61b38c,0x9b64c2b0,0x86d3d2d4,0xa00ae278,0xbdbdf21c};
    uint32_t value;
    std::memcpy(&value,dst.data(),4);
    value=~value;
    for(auto b:src){
        value^=b;
        value=(value>>4)^table[value&15];
        value=(value>>4)^table[value&15];
    }
    value=~value;
    std::memcpy(dst.data(),&value,4);
    return 4;
}
}
