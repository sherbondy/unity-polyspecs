#include "playback.hpp"
#include <snap/corejs_abi/cpp/abi.hpp>

using namespace snap::corejs_abi;
using ps::sound::Data;
using ps::sound::Voice;

namespace {
int render(Voice& voice,std::span<uint8_t> settings,std::span<uint8_t> destination){
    // [frames, channels, Hz, start, pitch, loop, pan, spatial blend, position]
    std::array<double,9> p;
    if(settings.size()!=sizeof(p)||destination.size()%sizeof(float)||
       reinterpret_cast<uintptr_t>(destination.data())%alignof(float))return -1;
    std::memcpy(p.data(),settings.data(),sizeof(p));
    for(double x:p)if(!std::isfinite(x)||std::abs(x)>100'000'000)return -1;
    for(int k:{0,1,2,5})if(std::floor(p[k])!=p[k])return -1;
    if(p[5]!=1&&p[5]!=0)return -1;
    auto samples=std::span<float>(reinterpret_cast<float*>(destination.data()),destination.size()/sizeof(float));
    const int result=voice.render(samples,int(p[0]),int(p[1]),int(p[2]),p[3],p[4],p[5]!=0,float(p[6]),float(p[7]));
    if(result>=0)std::memcpy(settings.data()+8*sizeof(double),&voice.cursor,sizeof(double));
    return result;
}

// Settings share the streaming prefix with three input fields appended:
// available frames, interleaved channel count, input frequency.
Value memory(Runtime rt,const Value&,std::span<const Value> args){
    if(args.size()!=3)return Value(-1);
    auto config=args[0].asArrayBufferView(rt),input=args[1].asArrayBufferView(rt),output=args[2].asArrayBufferView(rt);
    const auto settings=config.span(rt),source=input.span(rt),destination=output.span(rt);
    std::array<double,12> p;
    if(settings.size()!=sizeof(p)||source.size()%sizeof(float)||destination.size()%sizeof(float)||
       reinterpret_cast<uintptr_t>(source.data())%alignof(float)||
       reinterpret_cast<uintptr_t>(destination.data())%alignof(float))return Value(-1);
    std::memcpy(p.data(),settings.data(),sizeof(p));
    for(double x:p)if(!std::isfinite(x)||std::abs(x)>100'000'000)return Value(-1);
    for(int k:{0,1,2,5,9,10,11})if(std::floor(p[k])!=p[k])return Value(-1);
    if(p[2]!=48000||(p[5]!=1&&p[5]!=0))return Value(-1);
    double pos=p[3];
    const auto samples=std::span<const float>(reinterpret_cast<const float*>(source.data()),source.size()/sizeof(float));
    auto dst=std::span<float>(reinterpret_cast<float*>(destination.data()),destination.size()/sizeof(float));
    const auto result=Voice::memory(samples,int(p[9]),int(p[10]),int(p[11]),dst,int(p[0]),int(p[1]),
        pos,p[4],p[5]!=0,float(p[6]),float(p[7]));
    if(result>=0)std::memcpy(settings.data()+8*sizeof(double),&pos,sizeof(double));
    return Value(result);
}

Value open(Runtime rt,const Value&,std::span<const Value> args){
    if(args.size()!=2)return Value(-1);
    auto src=args[0].asArrayBufferView(rt);
    auto meta=args[1].asArrayBufferView(rt);
    if(meta.span(rt).size()!=3*sizeof(uint32_t))return Value(-1);
    auto audio=Data::parse(src.span(rt));
    if(!audio)return Value(-2);
    const uint32_t info[]={uint32_t(audio->frames),uint32_t(audio->channels),uint32_t(audio->rate)};
    std::memcpy(meta.span(rt).data(),info,sizeof(info));
    return rt.createFunction([audio](Runtime vm,const Value&,std::span<const Value>)->Value{
        return vm.createFunction([voice=std::make_shared<Voice>(audio)]
            (Runtime context,const Value&,std::span<const Value> inputs)->Value{
                if(inputs.size()!=2)return Value(-1);
                auto cfg=inputs[0].asArrayBufferView(context);
                auto dst=inputs[1].asArrayBufferView(context);
                return Value(render(*voice,cfg.span(context),dst.span(context)));
            });
    });
}
}

extern "C" __attribute__((visibility("default")))
void CoreJsOnLoad(CoreJsAbiRuntime* runtime,CoreJsAbiObject* module,void**){
    Runtime rt{runtime};
    ObjectView exports{*module};
    exports.setProperty(rt,"version",Value(1));
    exports.setProperty(rt,"renderPCM",rt.createFunction(&memory));
    exports.setProperty(rt,"openTrack",rt.createFunction(&open));
}
extern "C" __attribute__((visibility("default")))
void CoreJsOnUnload(CoreJsAbiRuntime*,void*){}
