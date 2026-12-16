#include "codec.hpp"
#include <algorithm>
#include <array>
#include <vector>
#include <cstdio>
using namespace ps::archive;
#define CHECK(x) do {if(!(x)){std::fprintf(stderr,"Archive codec test failed at %d\n",__LINE__);return 1;}}while(false)
int main(){
    std::array<uint8_t,3> abc={'a','b','c'};
    std::array<uint8_t,16> digest={},reference={0x67,0xc9,0x37,0x75,0xf7,0x15,0xab,0x8a,0xb0,0x11,0x78,0xca,0xf8,0x67,0x13,0xc6};
    CHECK(hash(abc,digest)==16&&digest==reference);
    CHECK(hash(abc,abc)<0&&hash(digest,digest)<0);
    std::array<uint8_t,4> result{};
    CHECK(crc(Bytes(abc).first(1),result)==4&&crc(Bytes(abc).subspan(1),result)==4);
    CHECK((result==std::array<uint8_t,4>{0xc2,0x41,0x24,0x35}));
    std::vector<uint8_t> input(131072),packed(input.size()+1024),output(input.size());
    for(size_t i=0;i<input.size();i++)input[i]=uint8_t(i/7+i%5);
    int size=pack(input,packed);
    CHECK(size>0&&size<int(input.size()));
    CHECK(lz4(Bytes(packed).first(size),output)==int(input.size())&&input==output);
    CHECK(lz4(Bytes(packed).first(size-2),output)<0&&lz4(Bytes(packed).first(size),Bytes(output).first(32))<0);
    CHECK(pack(input,input)<0&&lz4(Bytes(packed).first(size),Bytes(packed).subspan(2))<0);
    std::vector<uint8_t> block={93,0,0,128,0,0,53,27,203,17,240,124,47,26,17,182,196,9,208,75,99,255,255,54,72,0,0};
    std::array<uint8_t,448> plain;
    CHECK(lzma(block,plain)==448);
    for(size_t i=0;i<plain.size();i++)CHECK(plain[i]=="journey"[i%7]);
    for(size_t i=0;i<block.size();i++)CHECK(lzma(Bytes(block).first(i),plain)<0);
    CHECK(lzma(block,Bytes(plain).first(400))<0);
    block[0]=255;
    CHECK(lzma(block,plain)<0);
    std::puts("Archive codec checks passed");
}
