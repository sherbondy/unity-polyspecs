#include "codec.hpp"
#include <snap/corejs_abi/cpp/abi.hpp>

using namespace snap::corejs_abi;
namespace {
Value convert(Runtime rt, const Value&, std::span<const Value> args) {
    if (args.size() != 2) return Value(-1);
    auto meta = args[0].asArrayBufferView(rt);
    auto input = args[1].asArrayBufferView(rt);
    ps::image::Request plan;
    if (meta.span(rt).size() != sizeof(plan)) return Value(-1);
    std::memcpy(&plan, meta.span(rt).data(), sizeof(plan));
    auto result = std::make_shared<ps::image::Buffer>();
    if (!ps::image::convert(plan, input.span(rt), *result)) return Value(-2);
    std::memcpy(meta.span(rt).data(), &plan, sizeof(plan));
    // Return the exact byte count before allocating JS storage. The temporary
    // result is released on the first successful copy or with the closure.
    return rt.createFunction([result](Runtime vm, const Value&, std::span<const Value> dst) mutable -> Value {
        if (!result || dst.size() != 1) return Value(-1);
        auto out = dst[0].asArrayBufferView(vm);
        if (out.span(vm).size() != result->size) return Value(-1);
        std::memcpy(out.span(vm).data(), result->data, result->size);
        result.reset();
        return Value(1);
    });
}
}

extern "C" __attribute__((visibility("default")))
void CoreJsOnLoad(CoreJsAbiRuntime* runtime, CoreJsAbiObject* module, void**) {
    Runtime rt{runtime};
    ObjectView exports{*module};
    exports.setProperty(rt, "version", Value(1));
    exports.setProperty(rt, "convert", rt.createFunction(&convert));
}
extern "C" __attribute__((visibility("default")))
void CoreJsOnUnload(CoreJsAbiRuntime*, void*) {}
