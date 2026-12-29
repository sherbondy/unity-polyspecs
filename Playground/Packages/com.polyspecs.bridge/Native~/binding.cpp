#include "core.hpp"
#ifdef POLYSPECS_PHYSX
#include "world.hpp"
#include <cstring>
#include <new>
#endif
#include <snap/corejs_abi/cpp/abi.hpp>
using namespace snap::corejs_abi;

namespace {
#ifdef POLYSPECS_PHYSX
struct Delivery {
    Runtime vm;
    std::span<const Value> args;
    static int notify(void* context,std::span<uint8_t> bytes) noexcept {
        auto& d=*static_cast<Delivery*>(context);
        try{
            auto shared=d.args[2].asArrayBufferView(d.vm);
            auto input=shared.span(d.vm);
            if(input.size()<bytes.size())return -1;
            std::memcpy(input.data(),bytes.data(),bytes.size());
            auto result=d.args[3].asFunctionView(d.vm).call(d.vm);
            // The VM ran arbitrary managed code. Reacquire the view before
            // consuming the response and never dereference a cached address.
            auto output=shared.span(d.vm);
            if(output.size()<bytes.size()||!result.isNumber())return -1;
            std::memcpy(bytes.data(),output.data(),bytes.size());
            const double status=result.asNumber();
            return status==1?1:(status==0?0:-1);
        }catch(...){return -1;} // Never propagate exceptions into PhysX.
    }
};
#endif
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
                    if(args.size()!=2&&args.size()!=4)return Value(-1);
                    auto in=args[0].asArrayBufferView(vm);
                    auto out=args[1].asArrayBufferView(vm);
                    if(args.size()==2)return Value(world->execute(in.span(vm),out.span(vm)));
                    // The callback can run arbitrary code. Finish the step
                    // in owned storage and reacquire the destination view.
                    const size_t size=out.span(vm).size();
                    if(!size||size>16*1024*1024)return Value(-1);
                    std::unique_ptr<uint8_t[]> storage(new(std::nothrow) uint8_t[size]);
                    if(!storage)return Value(-5);
                    Delivery delivery{vm,args};
                    ps::ContactSink sink{&delivery,Delivery::notify};
                    const auto code=world->execute(in.span(vm),{storage.get(),size},&sink);
                    if(code>0){
                        const auto dst=out.span(vm);
                        const size_t bytes=size_t(code)*4;
                        if(bytes>size||dst.size()<bytes)return Value(-2);
                        std::memcpy(dst.data(),storage.get(),bytes);
                    }
                    return Value(code);
                });
        }));
#endif
    exports.setProperty(rt,"arc",rt.createFunction(&buffers<ps::arc>));
    exports.setProperty(rt,"unpack",rt.createFunction(&buffers<ps::unpack>));
    exports.setProperty(rt,"pairs",rt.createFunction(&buffers<ps::pairs>));
}
extern "C" __attribute__((visibility("default")))
void CoreJsOnUnload(CoreJsAbiRuntime*,void*) {}
