#include "compute.hpp"
#include <snap/corejs_abi/cpp/abi.hpp>
using namespace snap::corejs_abi;
namespace {
struct Context {
    std::unique_ptr<ps::gpu::Device> device;
    Value invoke(Runtime& vm,std::span<const Value> args) {
        try{
            if(!device)device=ps::gpu::open();
            if(!args.empty()){
                ps::gpu::check(args.size()>=2&&args.size()<=2+ps::gpu::MaxSlots,"Invalid compute arguments");
                // Keep borrowed memory pinned only for this synchronous call.
                std::vector<ps::gpu::Bytes> resources;
                for(const auto& arg:args.subspan(2))resources.push_back(arg.asArrayBufferView(vm).span(vm));
                ps::gpu::Dispatch request(args[0].asArrayBufferView(vm).span(vm),
                    args[1].asArrayBufferView(vm).span(vm),resources);
                device->run(request);
            }
            return vm.createStringFromUtf8("");
        }catch(const std::exception& ex){
            return vm.createStringFromUtf8(ex.what());
        }
    }
};
}
extern "C" __attribute__((visibility("default")))
void CoreJsOnLoad(CoreJsAbiRuntime* runtime,CoreJsAbiObject* module,void**){
    Runtime rt{runtime};
    ObjectView exports{*module};
    exports.setProperty(rt,"version",Value(1));
#ifdef __APPLE__
    exports.setProperty(rt,"metal",Value(1));
#else
    exports.setProperty(rt,"metal",Value(0));
#endif
    exports.setProperty(rt,"openCompute",rt.createFunction(
        [](Runtime owner,const Value&,std::span<const Value>)->Value{
            return owner.createFunction([ctx=std::make_shared<Context>()]
                (Runtime vm,const Value&,std::span<const Value> args)->Value{
                    return ctx->invoke(vm,args);
                });
        }));
}
extern "C" __attribute__((visibility("default")))
void CoreJsOnUnload(CoreJsAbiRuntime*,void*){}
