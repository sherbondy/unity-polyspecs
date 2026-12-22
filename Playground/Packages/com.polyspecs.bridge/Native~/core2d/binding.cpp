#include "core2d.hpp"
#include <snap/corejs_abi/cpp/abi.hpp>
#include <cstring>
using namespace snap::corejs_abi;
namespace {
struct Delivery {
    Runtime vm;
    std::span<const Value> args;
    static int notify(void* context,std::span<uint8_t> bytes) noexcept {
        auto& d=*static_cast<Delivery*>(context);
        try{
            auto shared=d.args[2].asArrayBufferView(d.vm);
            auto input=shared.span(d.vm);
            if(input.size()!=bytes.size())return -1;
            std::memcpy(input.data(),bytes.data(),bytes.size());
            auto result=d.args[3].asFunctionView(d.vm).call(d.vm);
            // The VM ran arbitrary managed code. Reacquire the view before
            // consuming the response and never dereference a cached address.
            auto output=shared.span(d.vm);
            if(output.size()!=bytes.size()||!result.isNumber())return -1;
            std::memcpy(bytes.data(),output.data(),bytes.size());
            const double status=result.asNumber();
            return status==1?1:(status==0?0:-1);
        }catch(...){return -1;} // Never propagate exceptions into Box2D.
    }
};
}

extern "C" __attribute__((visibility("default")))
void CoreJsOnLoad(CoreJsAbiRuntime* runtime,CoreJsAbiObject* module,void**) {
    Runtime rt{runtime};
    ObjectView exports{*module};
    exports.setProperty(rt,"version",Value(1));
    exports.setProperty(rt,"openCore2D",rt.createFunction(
        [](Runtime runtime,const Value&,std::span<const Value>)->Value{
            return runtime.createFunction([world=std::make_shared<ps::core2d::World>()]
                (Runtime vm,const Value&,std::span<const Value> args)->Value{
                    if(args.size()!=2&&args.size()!=4)return Value(-1);
                    auto source=args[0].asArrayBufferView(vm);
                    auto target=args[1].asArrayBufferView(vm);
                    Delivery delivery{vm,args};
                    ps::core2d::ContactSink sink{&delivery,Delivery::notify};
                    return Value(world->execute(source.span(vm),target.span(vm),args.size()==4?&sink:nullptr));
                });
        }));
}
extern "C" __attribute__((visibility("default")))
void CoreJsOnUnload(CoreJsAbiRuntime*,void*) {}
