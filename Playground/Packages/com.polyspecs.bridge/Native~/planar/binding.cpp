#include "planar.hpp"
#include <snap/corejs_abi/cpp/abi.hpp>
using namespace snap::corejs_abi;

extern "C" __attribute__((visibility("default")))
void CoreJsOnLoad(CoreJsAbiRuntime* runtime,CoreJsAbiObject* module,void**) {
    Runtime rt{runtime};
    ObjectView exports{*module};
    exports.setProperty(rt,"version",Value(1));
    exports.setProperty(rt,"openPlanar",rt.createFunction(
        [](Runtime runtime,const Value&,std::span<const Value>)->Value{
            return runtime.createFunction([world=std::make_shared<ps::planar::World>()]
                (Runtime vm,const Value&,std::span<const Value> args)->Value{
                    if(args.size()!=2)return Value(-1);
                    auto source=args[0].asArrayBufferView(vm);
                    auto target=args[1].asArrayBufferView(vm);
                    return Value(world->execute(source.span(vm),target.span(vm)));
                });
        }));
}
extern "C" __attribute__((visibility("default")))
void CoreJsOnUnload(CoreJsAbiRuntime*,void*) {}
