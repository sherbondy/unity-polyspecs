#include "bake.hpp"
#include <snap/corejs_abi/cpp/abi.hpp>
using namespace snap::corejs_abi;

extern "C" __attribute__((visibility("default")))
void CoreJsOnLoad(CoreJsAbiRuntime* runtime,CoreJsAbiObject* module,void**) {
    Runtime rt{runtime};
    ObjectView exports{*module};
    exports.setProperty(rt,"version",Value(1));
    exports.setProperty(rt,"bake",rt.createFunction(
        [](Runtime vm,const Value&,std::span<const Value> args)->Value{
            if(args.size()!=2)return Value(-1);
            auto source=args[0].asArrayBufferView(vm);
            auto destination=args[1].asArrayBufferView(vm);
            return Value(ps::navigation::bake(source.span(vm),destination.span(vm)));
        }));
}
extern "C" __attribute__((visibility("default")))
void CoreJsOnUnload(CoreJsAbiRuntime*,void*) {}
