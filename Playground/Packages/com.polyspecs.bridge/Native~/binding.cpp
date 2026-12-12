#include "core.hpp"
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
    exports.setProperty(rt,"unpack",rt.createFunction(&buffers<ps::unpack>));
    exports.setProperty(rt,"pairs",rt.createFunction(&buffers<ps::pairs>));
}
extern "C" __attribute__((visibility("default")))
void CoreJsOnUnload(CoreJsAbiRuntime*,void*) {}
