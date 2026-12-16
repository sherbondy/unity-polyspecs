// Compare decoded audio with the original interleaved test PCM, including a
// tail shorter than an encoder block. Separate tones catch channel swaps.
#include <vorbis/vorbisfile.h>
#include <algorithm>
#include <cmath>
#include <cstdio>
#include <fstream>
#include <vector>

int main(int argc,char** argv){
    if(argc!=3)return 1;
    std::ifstream in(argv[1],std::ios::binary);
    unsigned char header[44];
    if(!in.read(reinterpret_cast<char*>(header),44))return 2;
    int channels=header[22],rate=header[24]+header[25]*256;
    if(channels<1||channels>2)return 3;
    std::vector<short> raw;
    short sample;
    while(in.read(reinterpret_cast<char*>(&sample),2))raw.push_back(sample);
    const long long count=static_cast<long long>(raw.size()/channels);
    OggVorbis_File track;
    if(ov_fopen(argv[2],&track))return 4;
    const vorbis_info* info=ov_info(&track,-1);
    if(!info||info->rate!=rate||info->channels!=channels||ov_pcm_total(&track,-1)!=count)return 5;
    double signal=0,error=0;
    long long offset=0;
    for(;;){
        int stream;
        float** plane=nullptr;
        long n=ov_read_float(&track,&plane,1024,&stream);
        if(n<0||offset+n>count)return 6;
        if(!n)break;
        for(long i=0;i<n;i++)for(int ch=0;ch<channels;ch++){
            double expected=raw[(offset+i)*channels+ch]/32768.0,actual=plane[ch][i];
            if(!std::isfinite(actual))return 7;
            signal+=expected*expected;
            error+=(expected-actual)*(expected-actual);
        }
        offset+=n;
    }
    ov_clear(&track);
    double db=10*std::log10(signal/std::max(1e-30,error));
    std::printf("%d Hz, %d channels, %lld/%lld frames, %.1f dB\n",rate,channels,offset,count,db);
    return count==offset&&std::isfinite(db)&&db>20?0:8;
}
