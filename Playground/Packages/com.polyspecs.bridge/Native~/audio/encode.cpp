// Editor-side PCM16 to Ogg Vorbis conversion for locally generated tracks.
// The input is the canonical 44-byte WAV header written by AudioCompiler.
#include <vorbis/vorbisenc.h>
#include <ogg/ogg.h>
#include <array>
#include <algorithm>
#include <cstdint>
#include <cstdio>
#include <cstring>
#include <fstream>

namespace {
using Byte=unsigned char;
unsigned word(const Byte* p){return p[0]+256u*p[1];}
unsigned wide(const Byte* p){return word(p)+65536u*word(p+2);}

struct Encoder {
    vorbis_info info{};
    vorbis_comment comments{};
    vorbis_dsp_state state{};
    vorbis_block block{};
    ogg_stream_state stream{};
    bool analysis=false,ready=false,packets=false;
    std::ofstream out;
    Encoder(){
        vorbis_info_init(&info);
        vorbis_comment_init(&comments);
    }
    ~Encoder(){
        if(packets)ogg_stream_clear(&stream);
        if(ready)vorbis_block_clear(&block);
        if(analysis)vorbis_dsp_clear(&state);
        vorbis_comment_clear(&comments);
        vorbis_info_clear(&info);
    }
    bool pages(bool flush=false){
        ogg_page page;
        while(flush?ogg_stream_flush(&stream,&page):ogg_stream_pageout(&stream,&page)){
            out.write(reinterpret_cast<const char*>(page.header),page.header_len);
            out.write(reinterpret_cast<const char*>(page.body),page.body_len);
            if(!out)return false;
        }
        return true;
    }
    bool process(std::ifstream& input,const char* output,int rate,int channels,unsigned frames,float quality,int serial){
        if(vorbis_encode_init_vbr(&info,channels,rate,quality))return false;
        if(vorbis_analysis_init(&state,&info))return false;
        analysis=true;
        if(vorbis_block_init(&state,&block))return false;
        ready=true;
        if(ogg_stream_init(&stream,serial))return false;
        packets=true;
        out.open(output,std::ios::binary);
        if(!out)return false;
        ogg_packet a,b,c;
        if(vorbis_analysis_headerout(&state,&comments,&a,&b,&c)||
           ogg_stream_packetin(&stream,&a)||ogg_stream_packetin(&stream,&b)||
           ogg_stream_packetin(&stream,&c)||!pages(true))return false;
        std::array<Byte,4096*2*2> buffer;
        for(;;){
            const int count=std::min(4096u,frames);
            if(count){
                if(!input.read(reinterpret_cast<char*>(buffer.data()),count*channels*2))return false;
                float** pcm=vorbis_analysis_buffer(&state,count);
                if(!pcm)return false;
                const Byte* p=buffer.data();
                for(int i=0;i<count;i++)for(int ch=0;ch<channels;ch++,p+=2){
                    const int value=int(word(p));
                    pcm[ch][i]=(value>32767?value-65536:value)/32768.f;
                }
                frames-=count;
            }
            if(vorbis_analysis_wrote(&state,count))return false;
            int status;
            while((status=vorbis_analysis_blockout(&state,&block))==1){
                if(vorbis_analysis(&block,nullptr)||vorbis_bitrate_addblock(&block))return false;
                ogg_packet packet;
                int packetStatus;
                while((packetStatus=vorbis_bitrate_flushpacket(&state,&packet))==1)
                    if(ogg_stream_packetin(&stream,&packet)||!pages())return false;
                if(packetStatus<0)return false;
            }
            if(status<0)return false;
            if(!count)break;
        }
        if(!pages(true)||!ogg_stream_eos(&stream))return false;
        out.close();
        return !out.fail();
    }
};

bool encode(const char* source,const char* target,float quality){
    if(!std::strcmp(source,target))return false;
    std::ifstream file(source,std::ios::binary);
    Byte header[44];
    if(!file.read(reinterpret_cast<char*>(header),sizeof header))return false;
    const unsigned rate=wide(header+24),size=wide(header+40),channels=word(header+22);
    if(std::memcmp(header,"RIFF",4)||std::memcmp(header+8,"WAVEfmt ",8)||
       std::memcmp(header+36,"data",4)||wide(header+16)!=16||word(header+20)!=1||
       channels<1||channels>2||word(header+34)!=16||word(header+32)!=2*channels||
       rate<8000||rate>48000||wide(header+28)!=rate*channels*2||!size||
       size>128000000||size%(2*channels)||wide(header+4)!=size+36)return false;
    file.seekg(0,std::ios::end);
    if(file.tellg()!=std::streamoff(size+44))return false;
    file.seekg(44);
    // Stable stream serials make package identities independent of build time.
    uint32_t serial=2166136261u;
    char sample[4096];
    file.read(sample,std::min(4096u,size));
    for(int i=0;i<file.gcount();i++)serial=(serial^Byte(sample[i]))*16777619u;
    file.clear();file.seekg(44);
    return Encoder{}.process(file,target,int(rate),int(channels),size/(2*channels),quality,int((serial^size)&0x7fffffffu));
}
}
int main(int argc,char** argv){
    if(argc!=4||std::strlen(argv[3])!=1||argv[3][0]<'0'||argv[3][0]>'9')return 2;
    if(!encode(argv[1],argv[2],(argv[3][0]-'0')*.1f)){
        std::fputs("Expected a complete PolySpecs PCM16 track at 8 to 48 kHz.\n",stderr);
        return 1;
    }
    return 0;
}
