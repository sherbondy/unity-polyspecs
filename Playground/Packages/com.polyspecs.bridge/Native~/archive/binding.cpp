#include "codec.hpp"
#include <snap/corejs_abi/cpp/abi.hpp>
using namespace snap::corejs_abi;
namespace {
template<auto operation>
Value buffers(Runtime rt,const Value&,std::span<const Value> args){
    if(args.size()!=2)return Value(-1);
    auto src=args[0].asArrayBufferView(rt);
    auto dst=args[1].asArrayBufferView(rt);
    return Value(operation(src.span(rt),dst.span(rt)));
}
}
extern "C" __attribute__((visibility("default")))
void CoreJsOnLoad(CoreJsAbiRuntime* runtime,CoreJsAbiObject* module,void**){
    Runtime rt{runtime};
    ObjectView exports{*module};
    exports.setProperty(rt,"version",Value(1));
    exports.setProperty(rt,"lz4",rt.createFunction(&buffers<ps::archive::lz4>));
    exports.setProperty(rt,"pack",rt.createFunction(&buffers<ps::archive::pack>));
    exports.setProperty(rt,"lzma",rt.createFunction(&buffers<ps::archive::lzma>));
    exports.setProperty(rt,"hash",rt.createFunction(&buffers<ps::archive::hash>));
    exports.setProperty(rt,"crc",rt.createFunction(&buffers<ps::archive::crc>));
}
extern "C" __attribute__((visibility("default")))
void CoreJsOnUnload(CoreJsAbiRuntime*,void*){}
