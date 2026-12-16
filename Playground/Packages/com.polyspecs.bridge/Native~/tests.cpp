#include "core.hpp"
#include <cstdlib>
#include <iostream>
#include <random>
#include <set>
#include <vector>
#include <limits>
#define CHECK(x) do { if(!(x)){std::cerr<<"Failed at "<<__LINE__<<" "<<#x<<'\n'; return 1;} }while(false)
int main() {
    uint8_t vertex[54]={},out[32]={};
    float arc[3]={1,0,.5f},response[3]={};
    std::memcpy(vertex,arc,12);
    CHECK(ps::arc({vertex,12},out));
    std::memcpy(response,out,12);
    CHECK(std::abs(response[0]-.70710678f)<1e-6f&&response[0]==response[1]&&response[2]==1);
    CHECK(!ps::arc({vertex,11},out)&&!ps::arc({vertex,12},{out,11}));
    for(float bad:{-1.f,1.f,NAN,INFINITY}){
        arc[1]=bad;std::memcpy(vertex,arc,12);
        CHECK(!ps::arc({vertex,12},out));
    }
    float angles[6]={3,1,1,0,0,1};
    std::memcpy(vertex,angles,24);
    CHECK(ps::arc({vertex,24},out));
    std::memcpy(response,out,12);
    // libm may round asin(1) and atan2(1,0) differently.
    volatile float one=1.f;
    CHECK(response[0]==std::asin(one)&&response[1]==std::atan2(one,0.f)&&response[2]==0);
    CHECK(!ps::arc({vertex,24},{out,11})&&!ps::arc({vertex,16},out));
    angles[1]=1.01f;std::memcpy(vertex,angles,24);
    CHECK(!ps::arc({vertex,24},out));
    angles[0]=4;angles[1]=0;std::memcpy(vertex,angles,16);
    CHECK(ps::arc({vertex,16},out)&&!ps::arc({vertex,16},{out,23}));
    std::memcpy(angles,out,24);
    CHECK(angles[0]==0&&angles[3]==1&&angles[1]==std::sin(1.f)&&angles[4]==std::cos(1.f));
    angles[0]=4;angles[3]=INFINITY;std::memcpy(vertex,angles,16);
    CHECK(!ps::arc({vertex,16},out));
    std::memset(vertex,0,54);
    float limits[]={1,2,3,0,0,1,2,3,1,1};
    std::memcpy(vertex,limits,40);
    vertex[40]=vertex[41]=255;vertex[48]=127;vertex[52]=vertex[53]=255;
    CHECK(ps::unpack(vertex,out));
    float f[8]; std::memcpy(f,out,32);
    CHECK(f[0]==2 && f[1]==2 && f[2]==-3 && f[5]==-1 && f[7]==1);
    for(int i=0;i<54;i++) CHECK(!ps::unpack({vertex,size_t(i)},out));
    CHECK(!ps::unpack(vertex,{out,31}));
    std::memset(vertex,255,4);
    CHECK(!ps::unpack(vertex,out));
    std::mt19937 rng{21};
    std::uniform_real_distribution<float> value(-8,8);
    for(int trial=0;trial<200;trial++) {
        float b[100][7];
        for(auto& row:b) {
            for(int i=0;i<3;i++) {row[i]=value(rng);row[i+3]=row[i]+std::abs(value(rng));}
            row[6]=rng()%2;
        }
        std::set<int> expected;
        for(int i=0;i<100;i++)for(int j=i+1;j<100;j++){
            bool overlap=b[i][6]||b[j][6];
            for(int k=0;k<3;k++) overlap &= b[i][k]<=b[j][k+3] && b[j][k]<=b[i][k+3];
            if(overlap)expected.insert(i*100+j);
        }
        uint16_t result[10000];
        auto data=ps::Bytes(reinterpret_cast<uint8_t*>(b),sizeof b);
        int count=ps::pairs(data,{reinterpret_cast<uint8_t*>(result),sizeof result});
        CHECK(count==int(expected.size()));
        for(int i=0;i<count;i++) CHECK(expected.erase(result[i*2]*100+result[i*2+1])==1);
        CHECK(ps::pairs(data,{out,4})==-2);
    }
    // The final pair visits the two highest representable unsigned indices.
    // A second moving shape overlaps the first item at an inclusive face.
    {
        using Row=std::array<float,7>;
        std::vector<Row> rows(ps::shapeLimit);
        for(size_t i=0;i<rows.size();++i){
            float y=static_cast<float>(i*3);
            rows[i]={-4,y,0,4,y+1,0,0};
        }
        rows.back()=rows[rows.size()-2];
        rows.back()[6]=1;
        rows[1][1]=1;rows[0][6]=1;
        auto data=ps::Bytes(reinterpret_cast<uint8_t*>(rows.data()),rows.size()*sizeof(Row));
        auto result=ps::Bytes(out,8);
        CHECK(ps::pairs(data,result)==2);
        CHECK(ps::pairs(data,{out,4})==-2);
        uint16_t ids[4];std::memcpy(ids,out,sizeof ids);
        CHECK(ids[0]==0&&ids[1]==1&&ids[2]==65534&&ids[3]==65535);
        rows[0][6]=0;rows.back()[6]=0;
        CHECK(ps::pairs(data,result)==0);
        rows.back()[6]=std::numeric_limits<float>::quiet_NaN();
        CHECK(ps::pairs(data,result)==-1);
        rows.back()[6]=0;
        rows.emplace_back(Row{});
        CHECK(ps::pairs({reinterpret_cast<uint8_t*>(rows.data()),rows.size()*sizeof(Row)},result)==-1);
    }
    std::cout<<"Codec, sweep bounds, 65536 shapes and 990000 candidate pairs checked\n";
}
