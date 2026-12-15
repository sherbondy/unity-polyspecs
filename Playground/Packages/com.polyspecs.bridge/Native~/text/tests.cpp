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
    // The optional font is supplied locally. No font file belongs in the SDK.
    if(argc==2){
        std::ifstream file(argv[1],std::ios::binary);
        if(!file)return 2;
        input.insert(input.end(),std::istreambuf_iterator<char>(file),std::istreambuf_iterator<char>());
        if(call(1,0,86*64))return 3;
        int g=call(3,'A');
        if(!g||call(4,g,0)||call(5,g,4169,9)||call(5,g,4117,0))return 4;
        if(call(4,-1,0)!=16||call(6,0)!=23||call(2)||call(3,'A'))return 5;
    }
    std::cout<<"Font ABI checks passed\n";
}
