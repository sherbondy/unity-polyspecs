#include "compute.hpp"
#include <iostream>
#include <fstream>
#include <iterator>
using namespace ps::gpu;
std::vector<uint8_t> read(const char* p){
    std::ifstream f(p,std::ios::binary);
    return {std::istreambuf_iterator<char>(f),{}};
}
int main(int argc,char* argv[]){
    try{
        if(argc<3)return 1;
        auto code=read(argv[1]),desc=read(argv[2]);
        std::vector<std::vector<uint8_t>> resources;
        for(int i=3;i<argc;i++)resources.push_back(read(argv[i]));
        std::vector<Bytes> data;
        for(auto& storage:resources)data.emplace_back(storage);
        Dispatch request(desc,code,data);
        auto context=ps::gpu::open();
        context->run(request);
        for(size_t i=0;i<data.size();i++)if(request.slots[i].writable()){
            std::ofstream out(std::string(argv[3+i])+".out",std::ios::binary);
            out.write(reinterpret_cast<char*>(data[i].data()),data[i].size());
            if(!out)return 1;
        }
        return 0;
    }catch(const std::exception& e){std::cerr<<e.what()<<"\n";return 1;}
}
