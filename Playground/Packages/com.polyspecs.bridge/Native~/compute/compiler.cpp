// Offline compiler for Unity compute assets. DXC is loaded from the selected
// Unity editor. Only shader output and a compact resource layout reach Lens.
#include "dxcapi.h"
#include "spirv_msl.hpp"
#include <fstream>
#include <iostream>
#include <sstream>
#include <iomanip>
#include <stdexcept>
#include <set>
#include <string>
#include <algorithm>
#include <cstdint>
#include <vector>
#ifdef _WIN32
#include <atlbase.h>
#else
#include <dlfcn.h>
#endif

using namespace spirv_cross;
using std::string;
using std::vector;

namespace {
void require(bool valid,const string& message){
    if(!valid)throw std::runtime_error(message);
}
string read(const char* path){
    std::ifstream s(path,std::ios::binary|std::ios::ate);
    auto n=s.tellg();
    require(n>0&&n<=8*1024*1024,"Expected a nonempty HLSL file up to 8 MiB");
    string value(size_t(n),'\0');
    s.seekg(0);
    require(bool(s.read(value.data(),n)),"Failed to read kernel source");
    return value;
}
void save(const string& path,const char* bytes,size_t size){
    std::ofstream out(path,std::ios::binary);
    require(bool(out.write(bytes,std::streamsize(size)))&&bool(out.flush()),"Cannot write shader output");
}
void save(const string& path,const string& text){save(path,text.data(),text.size());}

vector<uint32_t> compile(const char* library,const string& source,const string& entry){
#ifdef _WIN32
    auto image=LoadLibraryA(library);
    auto create=image?reinterpret_cast<DxcCreateInstanceProc>(GetProcAddress(image,"DxcCreateInstance")):nullptr;
#else
    auto image=dlopen(library,RTLD_LOCAL|RTLD_NOW);
    auto create=image?reinterpret_cast<DxcCreateInstanceProc>(dlsym(image,"DxcCreateInstance")):nullptr;
#endif
    require(bool(create),"Could not load the Unity Editor DXC library");
    CComPtr<IDxcCompiler3> compiler;
    require(SUCCEEDED(create(CLSID_DxcCompiler,IID_PPV_ARGS(&compiler))),"Cannot initialize DXC");
    DxcBuffer input={source.data(),source.size(),DXC_CP_UTF8};
    std::wstring name(entry.begin(),entry.end());
    const wchar_t* args[]={L"-E",name.c_str(),L"-T",L"cs_6_0",L"-HV",L"2018",L"-O3",L"-spirv",
        L"-fspv-target-env=vulkan1.1",L"-fvk-use-dx-layout",L"-fvk-auto-shift-bindings",
        L"-fvk-t-shift",L"64",L"0",L"-fvk-u-shift",L"128",L"0",L"-fvk-s-shift",L"192",L"0",
        L"-fspv-preserve-interface",L"-Wno-ignored-attributes"};
    CComPtr<IDxcResult> result;
    require(SUCCEEDED(compiler->Compile(&input,args,UINT32(std::size(args)),nullptr,IID_PPV_ARGS(&result))),"DXC compilation failed");
    HRESULT status=E_FAIL;
    result->GetStatus(&status);
    if(FAILED(status)){
        CComPtr<IDxcBlobEncoding> errors;
        result->GetErrorBuffer(&errors);
        if(errors)throw std::runtime_error(string(static_cast<const char*>(errors->GetBufferPointer()),errors->GetBufferSize()));
        throw std::runtime_error("Shader compile error");
    }
    CComPtr<IDxcBlob> code;
    require(SUCCEEDED(result->GetResult(&code))&&code,"DXC returned no code");
    const auto* p=static_cast<const uint32_t*>(code->GetBufferPointer());
    size_t n=code->GetBufferSize();
    require(n>=20&&n%4==0&&n<=2*1024*1024&&p[0]==0x07230203u,"Invalid SPIR-V module");
    return {p,p+n/4};
}

string scalar(const SPIRType& type){
    switch(type.basetype){
        case SPIRType::Int:return "i";
        case SPIRType::UInt:return "u";
        case SPIRType::Boolean:return "b";
        case SPIRType::Float:return "f";
        default:throw std::runtime_error("Only 32-bit scalar, vector and matrix uniforms are supported");
    }
}

void convert(const vector<uint32_t>& code,const string& entry,const string& base){
    CompilerMSL msl(code);
    require(msl.get_execution_model()==spv::ExecutionModelGLCompute,"Expected a compute shader");
    auto options=msl.get_msl_options();
    options.set_msl_version(2,2);
    options.buffer_size_buffer_index=30;
    msl.set_msl_options(options);
    auto res=msl.get_shader_resources();
    require(res.sampled_images.empty()&&res.push_constant_buffers.empty()&&res.subpass_inputs.empty()&&
        res.atomic_counters.empty()&&res.acceleration_structures.empty(),"Unsupported compute resource type");
    // Preserve names before MSL renaming. The API uses the HLSL symbols.
    std::ostringstream meta;
    meta<<"{\"entry\":"<<std::quoted(entry)<<",\"threads\":[";
    for(int i=0;i<3;i++)meta<<(i?",":"")<<msl.get_execution_mode_argument(spv::ExecutionModeLocalSize,i);
    meta<<"],\"slots\":[";
    unsigned nb=0,nt=0,ns=0;
    std::set<unsigned> bindings;
    auto slot=[&](const Resource& r,char kind){
        auto index=msl.get_decoration(r.id,spv::DecorationBinding);
        auto set=msl.get_decoration(r.id,spv::DecorationDescriptorSet);
        const auto& t=msl.get_type(r.base_type_id);
        require(!set&&msl.get_type(r.type_id).array.empty()&&bindings.insert(index).second,
            "Each kernel resource needs a distinct non-array binding in register space zero");
        auto symbol=msl.get_name(r.id);
        if(symbol.empty())symbol=r.name;
        unsigned id=kind=='s'?ns++:kind=='c'||kind=='b'?nb++:nt++;
        MSLResourceBinding map{};
        map.stage=spv::ExecutionModelGLCompute;
        map.desc_set=set;map.binding=index;map.msl_buffer=map.msl_texture=map.msl_sampler=id;
        msl.add_msl_resource_binding(map);
        if(bindings.size()>1)meta<<',';
        meta<<"{\"name\":"<<std::quoted(symbol)<<",\"kind\":\""<<kind<<"\",\"binding\":"<<index<<",\"metal\":"<<id;
        if(kind=='c'){
            const size_t bytes=msl.get_declared_struct_size(t);
            require(bytes&&bytes<=65536,"Constant buffer exceeds 64 KiB");
            meta<<",\"bytes\":"<<bytes<<",\"fields\":[";
            for(uint32_t i=0;i<t.member_types.size();i++){
                const auto& f=msl.get_type(t.member_types[i]);
                require(f.width==32&&f.array.size()<=1,"Uniform storage must have 32-bit components");
                const auto& key=msl.get_member_name(r.base_type_id,i);
                meta<<(i?",":"")<<"{\"key\":"<<std::quoted(key)<<",\"at\":"<<msl.type_struct_member_offset(t,i)
                    <<",\"type\":\""<<scalar(f)<<"\",\"rows\":"<<f.vecsize<<",\"columns\":"<<f.columns;
                if(!f.array.empty())meta<<",\"count\":"<<f.array.front()<<",\"step\":"<<msl.type_struct_member_array_stride(t,i);
                if(f.columns>1)meta<<",\"pitch\":"<<msl.type_struct_member_matrix_stride(t,i)
                    <<",\"rowMajor\":"<<int(msl.has_member_decoration(r.base_type_id,i,spv::DecorationRowMajor));
                meta<<'}';
            }
            meta<<']';
        }else if(kind=='b'){
            const auto flags=msl.get_buffer_block_flags(r.id);
            require(t.member_types.size()==1,"Expected a structured or byte-address buffer");
            meta<<",\"stride\":"<<(msl.get_type(t.member_types[0]).array.empty()?msl.get_declared_struct_size(t):msl.type_struct_member_array_stride(t,0))
                <<",\"write\":"<<int(!flags.get(spv::DecorationNonWritable));
        }else if(kind=='t'||kind=='w'){
            require((t.image.dim==spv::Dim2D||t.image.dim==spv::Dim3D&&!t.image.arrayed)&&!t.image.ms,
                "Expected a 2D or 3D texture");
            meta<<",\"format\":"<<int(t.image.format)<<",\"dim\":"<<(t.image.arrayed?4:t.image.dim==spv::Dim2D?2:3)
                <<",\"scalar\":\""<<scalar(msl.get_type(t.image.type))<<"\"";
        }
        meta<<'}';
    };
    for(const auto& r:res.uniform_buffers)slot(r,'c');
    for(const auto& r:res.storage_buffers)slot(r,'b');
    for(const auto& r:res.separate_images)slot(r,'t');
    for(const auto& r:res.storage_images)slot(r,'w');
    for(const auto& r:res.separate_samplers)slot(r,'s');
    require(nb<=30&&nt<=24&&ns<=16&&bindings.size()<=48,"Too many compute bindings");
    auto metal=msl.compile();
    const string name=msl.get_cleansed_entry_point_name(entry,spv::ExecutionModelGLCompute);
    meta<<"],\"metalEntry\":"<<std::quoted(name)<<",\"sizes\":"<<int(msl.needs_buffer_size_buffer())<<"}";
    save(base+".metal",metal);
    save(base+".spv",reinterpret_cast<const char*>(code.data()),code.size()*4);
    save(base+".json",meta.str());
}
}

int main(int argc,char**argv){
    try{
        require(argc==5,"usage: polycompute DXC source.hlsl entry output-stem");
        const string kernel=argv[3];
        require(!kernel.empty()&&kernel.size()<256&&std::all_of(kernel.begin(),kernel.end(),
            [](unsigned char c){return std::isalnum(c)||c=='_';}),"Invalid kernel name");
        auto words=compile(argv[1],read(argv[2]),kernel);
        convert(words,kernel,argv[4]);
        return 0;
    }catch(const std::exception& e){std::cerr<<e.what()<<'\n';return 1;}
}
