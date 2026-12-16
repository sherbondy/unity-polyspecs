#include "playback.hpp"
#include <fstream>
#include <iostream>
#include <cstdlib>

using namespace ps::sound;
namespace {
#define CHECK(x) do{if(!(x)){std::cerr<<__FILE__<<":"<<__LINE__<<" requirement failed: "<<#x<<"\n";std::exit(1);}}while(false)
std::vector<uint8_t> file(const char* name){
    std::ifstream input(name,std::ios::binary);
    CHECK(input);
    return {std::istreambuf_iterator<char>(input),{}};
}
void exercise(std::span<const uint8_t> bytes,bool pcm){
    auto audio=Data::parse(bytes);
    CHECK(audio&&audio->pcm==pcm);
    const int count=audio->frames;
    const int channels=audio->channels;
    CHECK(count==audio->rate+177);
    Stream reader(audio);
    std::vector<float> reference(count*channels);
    CHECK(reader.decode(0,count,reference.data()));
    CHECK(!reader.decode(count,1,reference.data()));
    Voice one(audio),two(audio);
    std::vector<float> buffer(2*maxRequest,-10.f);
    constexpr double pitch=1.125;
    // Compare the contiguous result against irregular calls, including
    // multiple cache boundaries and a non-integral wrap at the loop point.
    for(double speed:{pitch,-2.25,.5,3.0}){
        auto start=count-64;
        CHECK(one.render(buffer,7896,2,48000,start,speed,true,.125f,.2f)==7896);
        int offset=0;
        double startAt=start;
        for(int n:{33,1,2041,4096,1725}){
            std::vector<float> other(n*2+4,11.f);
            CHECK(two.render(other,n,2,48000,startAt,speed,true,.125f,.2f)==n);
            startAt=-1;
            for(int i=0;i<n*2;++i)CHECK(other[i]==buffer[2*offset+i]&&std::isfinite(other[i]));
            for(int i=n*2;i<n*2+4;++i)CHECK(other[i]==11.f);
            offset+=n;
        }
        CHECK(offset==7896&&one.cursor==two.cursor);
    }
    // Seeking lands on the exact decoded frame, including the final one.
    for(int start:{0,count/2,count-1,count/3,7,4096,327,0}){
        CHECK(one.render(buffer,1,2,48000,start,1,false,0,0)==1);
        for(int k=0;k<2;++k){
            const float expected=reference[start*channels+(channels==1?0:k)];
            CHECK(std::abs(buffer[k]-expected)<1.e-5f);
        }
    }
    CHECK(two.render(buffer,16,2,48000,count-1,1,false,0,0)>0);
    CHECK(two.render(buffer,16,2,48000,-1,1,false,0,0)==0);
    for(int i=0;i<32;i++)CHECK(buffer[i]==0);
    CHECK(two.render(buffer,16,2,48000,0,1,false,1,0)==16);
    for(int i=0;i<16;i++)CHECK(buffer[2*i]==0);
    CHECK(two.render(buffer,16,2,48000,10,0,true,0,0)==0&&two.cursor==10);
    for(int i=0;i<32;i++)CHECK(buffer[i]==0);
    CHECK(two.render(buffer,16,1,48000,0,-1,false,0,0)==1);
    CHECK(one.render(buffer,1,2,48000,-1,4,true,0,0)<0);
    CHECK(one.render(buffer,100,1,48000,-1,NAN,true,0,0)<0);
    CHECK(one.render(buffer,100,3,48000,-1,1,true,0,0)<0);
    CHECK(one.render(buffer,100,1,0,-1,1,true,0,0)<0);
    CHECK(one.render(buffer,1,1,48000,count+1,1,true,0,0)<0);
    CHECK(one.render(buffer,maxRequest+1,1,48000,-1,1,true,0,0)<0);
    CHECK(one.render(std::span(buffer).first(3),2,2,48000,-1,1,true,0,0)<0);
    // Render the same decoded samples directly from managed clip storage.
    // The stream renderer and RAM renderer must agree to within 16-bit
    // quantization error at a reverse, fractional loop boundary.
    std::vector<float> actual(buffer.size());
    for(auto pitch:{1.0,-1.25,3.0,0.0}){
        double time=count-93.5;
        CHECK(one.render(buffer,7100,2,48000,time,pitch,true,0,0)==(pitch?7100:0));
        CHECK(Voice::memory(reference,count,channels,audio->rate,actual,7100,2,time,pitch,true,0,0)==(pitch?7100:0));
        CHECK(one.cursor==time);
        for(int i=0;i<14200;++i)CHECK(std::abs(buffer[i]-actual[i])<3.e-5f);
    }
    double t=0;
    auto raw=[&](int length,int channels,int rate){
        return Voice::memory(reference,length,channels,rate,actual,128,2,t,1,true,0,0);
    };
    CHECK(raw(count+1,channels,audio->rate)==-1);
    CHECK(raw(1,0,44100)==-1&&raw(100,9,44100)==-1&&raw(1,1,192001)==-1);
    CHECK(raw(512,8,192000)==128);
    reference[0]=NAN;t=0;
    CHECK(raw(100,1,48000)<0);
    CHECK(!Data::parse(bytes.first(30)));
    if(pcm)CHECK(!Data::parse(bytes.first(bytes.size()-2)));
    std::cout<<audio->rate<<" Hz "<<channels<<" ch "<<(pcm?"WAV":"Vorbis")<<" "<<count<<" frames, seek, pause, pan, bidirectional loop and rate changes passed\n";
}
}
int main(int argc,char** argv){
    CHECK(argc==3);
    exercise(file(argv[1]),true);
    exercise(file(argv[2]),false);
}
