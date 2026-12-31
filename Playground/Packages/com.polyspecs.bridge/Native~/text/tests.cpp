#include "face.hpp"
#include <array>
#include <iostream>
#include <cstring>
#include <fstream>
#include <vector>

int main(int argc,char** argv){
    ps::text::Face session;
    std::vector<std::uint8_t> input(32),output(512*512);
    auto call=[&](int cmd,int a=0,int b=0,int c=0){
        const std::int32_t args[]{cmd,a,b,c};
        std::memcpy(input.data(),args,sizeof(args));
        return session.execute(input,output);
    };
    if(session.execute({},output)!=101||call(1)!=4||call(3,65)!=0||call(4,1)!=35||call(6,1024)!=35||call(2))return 1;
    if(call(11,'A',1)!=35)return 16;
    if(argc==3&&std::strcmp(argv[1],"--color")==0){
        std::ifstream file(argv[2],std::ios::binary);
        if(!file)return 21;
        input.insert(input.end(),std::istreambuf_iterator<char>(file),std::istreambuf_iterator<char>());
        for(int size:{40,23,96}){
            std::int32_t hasColor=-1;
            std::memcpy(output.data()+10*sizeof(hasColor),&hasColor,sizeof(hasColor));
            if(size==40?call(1,0,size*64):call(6,size*64))return 22;
            std::memcpy(&hasColor,output.data()+10*sizeof(hasColor),sizeof(hasColor));
            if(hasColor!=1)return 23;
        }
        if(call(2))return 24;
    }
    // The optional font is supplied locally. No font file belongs in the SDK.
    if(argc==2){
        std::ifstream file(argv[1],std::ios::binary);
        if(!file)return 2;
        input.insert(input.end(),std::istreambuf_iterator<char>(file),std::istreambuf_iterator<char>());
        if(call(1,0,86*64))return 3;
        std::int32_t hasColor=-1;
        std::memcpy(&hasColor,output.data()+10*sizeof(hasColor),sizeof(hasColor));
        if(hasColor!=0&&hasColor!=1)return 20;
        int g=call(3,'A');
        std::int32_t index=-1;
        if(call(11,'A',0)!=4||call(11,-1,1)!=4||call(11,0x110000,1)!=4)return 17;
        if(call(11,'A',1)||session.execute(input,{})!=101)return 18;
        std::memcpy(&index,output.data(),sizeof(index));
        if(index!=0||call(3,'A')!=g)return 19;
        if(!g||call(4,g,0)||call(5,g,4169,9)||call(5,g,4117,0))return 4;
        if(call(4,-1,0)!=16||call(6,-1)!=23||call(6,16385*64)!=23)return 5;
        if(call(6,0)||call(4,g)||call(6,16384*64)||call(4,g))return 6;
        if(call(1,0,0))return 7;
        std::int32_t design[10]{};
        std::memcpy(design,output.data(),sizeof(design));
        if(design[0]<1||design[9]!=design[0]*64)return 8;
        input.resize(32);
        if(call(8,12,32*64)!=101||call(9,-1,64)!=101||call(8,0,0)!=23)return 9;
        const std::int32_t pair[]={g,60*64};
        input.resize(40);std::memcpy(input.data()+32,pair,sizeof(pair));
        if(call(9,1,100*64))return 10;
        input.resize(34);const std::uint16_t ch='A';
        std::memcpy(input.data()+32,&ch,sizeof(ch));
        if(call(8,1,20*64))return 11;
        std::int32_t run[14]{};std::memcpy(run,output.data(),sizeof(run));
        if(run[0]!=1||run[8]!=g||run[9]!=0||run[10]!=12*64||call(2)||call(3,'A'))return 12;
        if(call(8,1,64)!=35||call(9,1,64)!=35)return 13;
        const std::uint16_t mixed[]={'A',' ',0x05d0,0x05d1,' ',0x31};
        input.resize(32+sizeof(mixed));std::memcpy(input.data()+32,mixed,sizeof(mixed));
        if(call(10,6,0)||output[32]!=0||output[34]!=1||output[37]!=2||output[38]==output[40])return 14;
        if(call(10,6,2)!=101||call(10,25,0)!=101)return 15;
    }
    std::cout<<"Font ABI checks passed\n";
}
