#include "bridge.hpp"
#include <snap/corejs_abi/cpp/abi.hpp>
#include "imports.inc"

using namespace snap::corejs_abi;
using namespace poly::abi;
namespace {
struct Entry {
    Runtime vm;
    std::span<const Value> args;
    Value transfer(std::shared_ptr<std::vector<uint8_t>> bytes) {
        return vm.createArrayBuffer(*bytes,[owner=bytes](uint8_t*){});
    }
    static void callback(void* data,uint32_t slot,Bytes frame){
        auto& entry=*static_cast<Entry*>(data);
        check(entry.args.size()==2,"No synchronous delegate for this native call");
        auto buffer=std::make_shared<std::vector<uint8_t>>(frame.begin(),frame.end());
        std::array<Value,2> values{Value(slot),entry.transfer(buffer)};
        auto result=entry.args[1].asFunctionView(entry.vm).call(entry.vm,values);
        check(result.isUndefined(),"Managed native callback failed");
        std::memcpy(frame.data(),buffer->data(),frame.size());
    }
    Value run(Session& session){
        try{
            check(args.size()==1||args.size()==2,"Expected an argument frame and an optional delegate");
            auto data=args.front().asArrayBufferView(vm).span(vm);
            Call call(session,data);
            if(call.id>=Call::Memory){call.memory();return Value();}
            Callback scope(session,this,callback);
            std::vector<uint8_t> text;
            dispatch(call,text);
            scope.checkError();
            if(text.empty())return Value();
            return transfer(std::make_shared<std::vector<uint8_t>>(std::move(text)));
        }catch(const std::exception& ex){
            return vm.createStringFromUtf8(ex.what());
        }catch(...){
            return vm.createStringFromUtf8("Unrecognized exception in native plugin");
        }
    }
};
}

extern "C" __attribute__((visibility("default")))
void CoreJsOnLoad(CoreJsAbiRuntime* runtime,CoreJsAbiObject* module,void**){
    Runtime rt{runtime};
    ObjectView exports{*module};
    exports.setProperty(rt,"version",Value(1));
    exports.setProperty(rt,"openPlugins",rt.createFunction(
        [](Runtime owner,const Value&,std::span<const Value>)->Value{
            return owner.createFunction([session=std::make_shared<Session>()]
                (Runtime vm,const Value&,std::span<const Value> args)->Value{
                    return Entry{vm,args}.run(*session);
                });
        }));
}
extern "C" __attribute__((visibility("default")))
void CoreJsOnUnload(CoreJsAbiRuntime*,void*){}
