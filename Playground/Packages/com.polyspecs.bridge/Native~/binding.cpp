#include "core.hpp"
#ifdef POLYSPECS_PHYSX
#include "world.hpp"
#endif
#include <snap/corejs_abi/cpp/abi.hpp>
using namespace snap::corejs_abi;

namespace {
template<auto Operation>
Value buffers(Runtime rt,const Value&,std::span<const Value> args) {
    if(args.size()!=2) return Value{};
    auto source=args[0].asArrayBufferView(rt);
    auto destination=args[1].asArrayBufferView(rt);
    return Value(Operation(source.span(rt),destination.span(rt)));
}
}
extern "C" __attribute__((visibility("default")))
void CoreJsOnLoad(CoreJsAbiRuntime* runtime,CoreJsAbiObject* module,void**) {
    Runtime rt{runtime};
    ObjectView exports{*module};
    exports.setProperty(rt,"version",Value(1));
#ifdef POLYSPECS_PHYSX
    exports.setProperty(rt,"openPhysics3D",rt.createFunction(
        [](Runtime runtime,const Value&,std::span<const Value>)->Value {
            return runtime.createFunction([world=std::make_shared<ps::World>()]
                (Runtime vm,const Value&,std::span<const Value> args) -> Value {
                    if(args.size()!=2)return Value(-1);
                    auto in=args[0].asArrayBufferView(vm);
                    auto out=args[1].asArrayBufferView(vm);
                    return Value(world->execute(in.span(vm),out.span(vm)));
                });
        }));
#endif
    exports.setProperty(rt,"arc",rt.createFunction(&buffers<ps::arc>));
    exports.setProperty(rt,"unpack",rt.createFunction(&buffers<ps::unpack>));
    exports.setProperty(rt,"pairs",rt.createFunction(&buffers<ps::pairs>));
}
extern "C" __attribute__((visibility("default")))
void CoreJsOnUnload(CoreJsAbiRuntime*,void*) {}
