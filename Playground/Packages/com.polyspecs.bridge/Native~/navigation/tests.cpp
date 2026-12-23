#include "bake.hpp"
#include <algorithm>
#include <cmath>
#include <cstdio>
#include <limits>
#include <vector>
using namespace ps::navigation;
namespace {
#define CHECK(t) do{ if(!(t)){std::fprintf(stderr,"line %d: %s\n",__LINE__,#t);return 1;} }while(false)
std::span<std::uint8_t> view(std::vector<float>& data){
    return {reinterpret_cast<std::uint8_t*>(data.data()),data.size()*sizeof(float)};
}
}
int main(){
    std::vector<float> src={
        1,.125f,.5f,2,45,.75f,0,64,-4,-1,-4,4,2,4,2,0,
        0,-4,0,-4, -4,0,4, 4,0,4,
        0,-4,0,-4, 4,0,4, 4,0,-4
    };
    std::vector<float> out(8,123);
    int n=bake(view(src),view(out));
    CHECK(n>8&&n<500);
    for(auto value:out)CHECK(value==123);
    out.resize(n+4,123);
    CHECK(bake(view(src),view(out))==n);
    CHECK(out[0]==1&&out[1]>=4&&out[2]>=2&&out[1]*3+out[2]*4+3==n);
    CHECK(out[n]==123);
    size_t start=3+size_t(out[1])*3;
    for(size_t i=3;i<start;i+=3){
        CHECK(std::abs(out[i])<=3.5001f&&std::abs(out[i+2])<=3.5001f);
        CHECK(std::abs(out[i+1]-.0625f)<.0001f);
    }
    for(int i=int(start);i<n;i+=4){
        CHECK(out[i+3]==0);
        for(int j=0;j<3;j++)CHECK(out[i+j]>=0&&out[i+j]<out[1]);
    }
    auto marked=src;
    marked[15]=1;
    marked.insert(marked.end(),{3,-1,1,-3,-3,-3,3,3,3,3,-3});
    out.resize(4096);
    CHECK(bake(view(marked),view(out))>n);
    bool found=false;
    for(int i=6+int(out[1])*3;i<3+out[1]*3+out[2]*4;i+=4)if(out[i]==3)found=true;
    CHECK(found);
    for(size_t len=0;len<view(src).size();len++)CHECK(bake(view(src).first(len),view(out))<0);
    for(size_t i=0;i<src.size();i++){
        auto invalid=src;invalid[i]=std::numeric_limits<float>::quiet_NaN();
        CHECK(bake(view(invalid),view(out))<0);
    }
    for(const auto& [slot,value]:std::vector<std::pair<int,float>>{
        {0,2},{1,0},{2,-1},{3,10000},{5,-1},{7,4096},{11,99999},{14,-1},{14,.5f},{16,32}}){
        auto invalid=src;
        invalid[slot]=value;
        CHECK(bake(view(invalid),view(out))<0);
    }
    // A large floor crossing all four tiles must end at the bounds,
    // retaining border geometry for erosion up to that boundary.
    auto clipped=src;
    clipped[8]=clipped[10]=-1.42f;
    clipped[11]=clipped[13]=2.01f;
    clipped[7]=16;
    CHECK(bake(view(clipped),view(out))>3);
    float xmin=10,xmax=-10;
    for(int i=3;i<3+int(out[1])*3;i+=3){
        xmin=std::min(xmin,out[i]);xmax=std::max(xmax,out[i]);
        CHECK(out[i+2]>=-1.5001f&&out[i+2]<=2.1251f);
    }
    CHECK(std::abs(xmin+1.5f)<.0001f&&std::abs(xmax-2.125f)<.0001f);
    // A sloped floor has extra heights without any extra path nodes. Both
    // detail densities preserve the legacy vertex/index prefix exactly.
    auto ramp=src;
    ramp[9]=-2;ramp[12]=2;
    for(int i=16;i<36;i+=10)for(int j=1;j<10;j+=3)ramp[i+j+1]=ramp[i+j]*.2f;
    auto coarse=out;
    const int base=bake(view(ramp),view(coarse));
    CHECK(base>3&&base<int(coarse.size()));
    for(int version:{3,4}){
        ramp[0]=float(version);
        std::vector<float> sizeProbe(2,231);
        int total=bake(view(ramp),view(sizeProbe));
        CHECK(total>base&&(total-base)%10==0&&total<100000);
        CHECK(sizeProbe[0]==231&&sizeProbe[1]==231);
        std::vector<float> detailed(total);
        CHECK(bake(view(ramp),view(detailed))==total);
        CHECK(detailed.front()==float(version));
        CHECK(std::equal(coarse.begin()+1,coarse.begin()+base,detailed.begin()+1));
        for(int i=base;i<total;i+=10){
            CHECK(detailed[i]>=0&&detailed[i]<detailed[1]);
            for(int j=1;j<10;j+=3){
                const float x=detailed[i+j],y=detailed[i+j+1],z=detailed[i+j+2];
                CHECK(std::abs(x)<4&&std::abs(z)<4&&std::abs(.2f*x-y)<.3f);
            }
        }
    }
    auto empty=src;
    empty[16]=1;empty[26]=1;
    CHECK(bake(view(empty),view(out))==3&&out[1]==0&&out[2]==0);
    std::printf("Baked a tiled surface, applied modifiers and rejected invalid packets.\n");
}
