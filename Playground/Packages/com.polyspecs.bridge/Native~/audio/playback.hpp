#pragma once

#include <algorithm>
#include <array>
#include <cmath>
#include <cstdint>
#include <cstdio>
#include <cstring>
#include <memory>
#include <span>
#include <mutex>
#include <vector>
#define OV_EXCLUDE_STATIC_CALLBACKS
#include <vorbis/vorbisfile.h>

// Only package-local audio, produced from imported Unity clips. The immutable
// source is shared; every simultaneous voice has its own decoder and cursor.
namespace ps::sound {
constexpr int maxFrames=32'000'000, maxRequest=16'384, maxBytes=25'000'000;
struct Data {
    std::vector<uint8_t> bytes;
    int rate=0,channels=0,frames=0;
    bool pcm=false;
    explicit Data(std::span<const uint8_t> raw):bytes(raw.begin(),raw.end()){}
    static std::shared_ptr<const Data> parse(std::span<const uint8_t> raw);
};

struct Stream {
    std::shared_ptr<const Data> audio;
    size_t offset=0;
    OggVorbis_File decoder{};
    bool ready=false;
    explicit Stream(std::shared_ptr<const Data> data):audio(std::move(data)){}
    Stream(const Stream&)=delete;
    Stream& operator=(const Stream&)=delete;
    ~Stream(){if(ready)ov_clear(&decoder);}
    static size_t read(void* out,size_t size,size_t count,void* handle){
        auto& s=*static_cast<Stream*>(handle);
        const auto& raw=s.audio->bytes;
        if(!size||!count)return 0;
        count=std::min(count,(raw.size()-s.offset)/size);
        if(count)std::memcpy(out,raw.data()+s.offset,count*size);
        s.offset+=count*size;
        return count;
    }
    static long tell(void* handle){
        return static_cast<long>(static_cast<Stream*>(handle)->offset);
    }
    static int seek(void* handle,ogg_int64_t delta,int origin){
        auto& s=*static_cast<Stream*>(handle);
        const auto length=static_cast<ogg_int64_t>(s.audio->bytes.size());
        ogg_int64_t start=0;
        if(origin==SEEK_CUR)start=static_cast<ogg_int64_t>(s.offset);
        else if(origin==SEEK_END)start=length;
        else if(origin!=SEEK_SET)return -1;
        if(delta< -start||delta>length-start)return -1;
        s.offset=static_cast<size_t>(start+delta);
        return 0;
    }
    bool open(){
        if(audio->pcm)return true;
        if(!ready){
            offset=0;
            if(ov_open_callbacks(this,&decoder,nullptr,0,{read,seek,nullptr,tell})<0)return false;
            ready=true;
        }
        return ov_seekable(&decoder)&&ov_streams(&decoder)==1;
    }
    bool decode(int start,int count,float* interleaved){
        if(start<0||count<=0||start>audio->frames-count||!open())return false;
        const auto channels=audio->channels;
        if(audio->pcm){
            const uint8_t* src=audio->bytes.data()+44+2*channels*start;
            for(int i=0;i<count*channels;++i){
                const auto sample=static_cast<int16_t>(src[0]|src[1]<<8);
                interleaved[i]=sample*(1.f/32768);
                src+=2;
            }
            return true;
        }
        if(ov_pcm_tell(&decoder)!=start&&ov_pcm_seek(&decoder,start))return false;
        while(count>0){
            float** p=nullptr;
            int section=0;
            const int n=static_cast<int>(ov_read_float(&decoder,&p,count,&section));
            if(n<=0||n>count||!p||section)return false;
            for(int i=0;i<n;++i)for(int c=0;c<channels;++c){
                const float x=p[c][i];
                if(!std::isfinite(x))return false;
                *interleaved++=x;
            }
            count-=n;
        }
        return true;
    }
};

inline std::shared_ptr<const Data> Data::parse(std::span<const uint8_t> raw){
    if(raw.size()<46||raw.size()>maxBytes)return {};
    auto data=std::make_shared<Data>(raw);
    if(!std::memcmp(raw.data(),"RIFF",4)){
        auto u16=[&](int i){return unsigned(raw[i])+(unsigned(raw[i+1])<<8);};
        auto u32=[&](int i){return u16(i)|(u16(i+2)<<16);};
        // Only the canonical PCM16 layout written by the exporter.
        if(std::memcmp(raw.data()+8,"WAVEfmt ",8)||std::memcmp(raw.data()+36,"data",4)||
           u32(4)!=raw.size()-8||u32(16)!=16||u16(20)!=1||u16(34)!=16||u32(40)!=raw.size()-44)return {};
        if(u16(22)<1||u16(22)>2||u16(32)!=2*u16(22)||u32(40)%u16(32)||u32(28)!=u32(24)*u16(32))return {};
        data->channels=static_cast<int>(u16(22));
        data->rate=static_cast<int>(u32(24));
        data->frames=static_cast<int>(u32(40)/u16(32));
        data->pcm=true;
    }else{
        if(std::memcmp(raw.data(),"OggS",4)||raw[4]!=0||raw[5]!=2||raw[26]!=1||
           raw[27]!=30||raw[28]!=1||std::memcmp(raw.data()+29,"vorbis",6))return {};
        Stream check(data);
        if(!check.open())return {};
        auto* info=ov_info(&check.decoder,0);
        const auto count=ov_pcm_total(&check.decoder,0);
        if(!info||info->channels<1||info->channels>2||info->rate<8000||info->rate>48000||
            count<=0||count>maxFrames)return {};
        data->channels=info->channels;
        data->rate=static_cast<int>(info->rate);
        data->frames=static_cast<int>(count);
    }
    return data->rate>0&&data->rate<=48000?data:nullptr;
}

// The unfaded samples remain interleaved by channel throughout. Decode at
// most three pages per active voice even for very long, looping clips.
// Matching pages on both sides of a loop avoid seeks on every filter tap.
struct Voice {
    static constexpr int size=4096;
    struct Page {
        int first=-size;
        std::array<float,size*2> pcm;
    };
    Stream stream;
    double cursor=0;
    std::array<Page,3> cache;
    int current=0;
    explicit Voice(std::shared_ptr<const Data> data):stream(std::move(data)){}
    const float* fetch(int index){
        const auto& src=*stream.audio;
        auto contains=[&](const Page& q){return unsigned(index-q.first)<size;};
        if(!contains(cache[current])){
            int hit=-1;
            for(int i=0;i<3;i++)if(contains(cache[i])){hit=i;break;}
            if(hit<0){
                hit=(current+1)%3;
                auto& q=cache[hit];
                const int first=index-index%size;
                q.first=-size;
                if(!stream.decode(first,std::min(size,src.frames-first),q.pcm.data()))return nullptr;
                q.first=first;
            }
            current=hit;
        }
        const auto& page=cache[current];
        return page.pcm.data()+(index-page.first)*src.channels;
    }

    // Fourteen sidelobes and a central pair. Choose a low-pass cutoff
    // based on the rate ratio so pitching up does not fold high frequencies
    // onto the wanted signal. Sum each phase to one to preserve DC.
    static constexpr int radius=8,phases=128,steps=16;
    struct Kernel {
        float table[phases+1][2*radius]{};
        explicit Kernel(int speed){
            constexpr double pi=3.14159265358979323846;
            const double cutoff=double(steps)/speed;
            for(int k=0;k<=phases;++k){
                auto& row=table[k];
                double sum=0;
                for(int j=0;j<2*radius;++j){
                    const double angle=pi*(j-radius+1-double(k)/phases);
                    const double sinc=angle==0?cutoff:std::sin(cutoff*angle)/angle;
                    const double window=.42+.5*std::cos(angle/radius)+.08*std::cos(angle*2/radius);
                    sum+=row[j]=static_cast<float>(sinc*window);
                }
                for(auto& weight:row)weight=static_cast<float>(weight/sum);
            }
        }
        static const Kernel& get(double scale){
            // Different previews may share this module. Cache each immutable kernel once.
            static std::array<std::once_flag,11*steps+1> ready;
            static std::array<std::unique_ptr<Kernel>,11*steps+1> bank;
            const int speed=std::clamp(static_cast<int>(std::ceil(scale*steps)),steps,steps*12);
            auto& value=bank[speed-steps];
            std::call_once(ready[speed-steps],[&]{value=std::make_unique<Kernel>(speed);});
            return *value;
        }
    };

    // Start is expressed in source frames. -1 continues fractional playback.
    // Caller controls volume and spatial attenuation on the AudioComponent.
    int render(std::span<float> out,int count,int channels,int rate,double start,
               double pitch,bool loop,float pan,float blend){
        const auto& src=*stream.audio;
        if(!std::isfinite(start)||!(start==-1||(start>=0&&start<=src.frames)))return -1;
        double next=start==-1?cursor:start;
        const auto result=renderFrames(src,[this](int i){return fetch(i);},out,count,channels,rate,
            next,pitch,loop,pan,blend);
        if(result>=0)cursor=next;
        return result;
    }
    // The memory path borrows a Float32Array only for this invocation.
    // Changes from AudioClip.SetData become audible on the next fill.
    static int memory(std::span<const float> storage,int frames,int chans,int hz,
                      std::span<float> out,int count,int channels,double& position,
                      double pitch,bool loop,float pan,float blend){
        if(frames<=0||frames>maxFrames||chans<1||chans>8||hz<1||hz>192000||
            size_t(frames)*chans>storage.size()||!std::isfinite(position)||std::abs(position)>1.e8)return -1;
        struct {int frames,channels,rate;} src{frames,chans,hz};
        return renderFrames(src,[&](int at){return storage.data()+size_t(at)*chans;},out,count,channels,
            48000,position,pitch,loop,pan,blend);
    }
    template<class Source,class Fetch>
    static int renderFrames(const Source& src,Fetch fetch,std::span<float> out,int count,int channels,
                            int rate,double& cursor,double pitch,bool loop,float pan,float blend){
        if(count<0||count>maxRequest||channels<1||channels>2||size_t(count*channels)>out.size()||
            rate!=48000||!std::isfinite(pitch)||std::abs(pitch)>3||!std::isfinite(pan)||std::abs(pan)>1||
            !std::isfinite(blend)||blend<0||blend>1)return -1;
        auto stereo=[&](const float* frame,float& l,float& r,float gain){
            l+=gain*frame[0];
            r+=gain*frame[src.channels==1?0:1];
            if(src.channels<=2)return;
            // Preserve L/R. Route center to both outputs, reduce surround
            // and omit the dedicated low-frequency channel on glasses.
            constexpr float mix=.70710678f;
            const int ch=src.channels;
            const int sides=ch==4?2:(ch>=6?4:3);
            if(ch!=4){l+=gain*mix*frame[2];r+=gain*mix*frame[2];}
            if(sides+1<ch){l+=gain*mix*frame[sides];r+=gain*mix*frame[sides+1];}
            if(ch==7){l+=gain*.5f*frame[6];r+=gain*.5f*frame[6];}
            if(ch==8){l+=gain*mix*frame[6];r+=gain*mix*frame[7];}
        };
        std::fill_n(out.begin(),count*channels,0.f);
        if(!count||!pitch)return 0;
        const double delta=pitch*src.rate/rate;
        const bool direct=std::abs(delta)==1&&cursor==std::floor(cursor);
        const auto* kernel=direct?nullptr:&Kernel::get(std::abs(delta));
        const float lGain=1-std::max(pan,0.f),rGain=1+std::min(pan,0.f);
        const int len=src.frames;
        const auto wrap=[len](int i){return (i%len+len)%len;};
        int frames=0;
        for(;frames<count;++frames){
            if(cursor<0||cursor>=len){
                if(!loop)break;
                cursor-=std::floor(cursor/len)*len;
                if(cursor>=len)cursor=0;
            }
            const int n=static_cast<int>(cursor);
            float l=0,r=0;
            if(direct){
                const float* s=fetch(n);
                if(!s)return -2;
                stereo(s,l,r,1);
            }else{
                const int phase=static_cast<int>((cursor-n)*phases+.5);
                const float* row=kernel->table[phase];
                for(int j=0;j<2*radius;++j){
                    int index=n+j-radius+1;
                    if(index<0||index>=len)index=loop?wrap(index):std::clamp(index,0,len-1);
                    const float* s=fetch(index);
                    if(!s)return -2;
                    stereo(s,l,r,row[j]);
                }
            }
            cursor+=delta;
            if(!std::isfinite(l)||!std::isfinite(r))return -2;
            const float mid=l*.5f+r*.5f;
            if(channels==1)out[frames]=std::clamp(mid,-1.f,1.f);
            else{
                out[2*frames]=std::clamp(l*lGain*(1-blend)+mid*blend,-1.f,1.f);
                out[2*frames+1]=std::clamp(r*rGain*(1-blend)+mid*blend,-1.f,1.f);
            }
        }
        return frames;
    }
};
}
