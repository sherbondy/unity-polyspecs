#include "face.hpp"
#include <snap/corejs_abi/cpp/abi.hpp>
using namespace snap::corejs_abi;
extern "C" __attribute__((visibility("default")))
void CoreJsOnLoad(CoreJsAbiRuntime* runtime,CoreJsAbiObject* module,void**) {
    Runtime rt{runtime};
    ObjectView exports{*module};
    exports.setProperty(rt,"version",Value(1));
    exports.setProperty(rt,"openFace",rt.createFunction(
        [](Runtime owner,const Value&,std::span<const Value>)->Value{
            return owner.createFunction([face=std::make_shared<ps::text::Face>()]
                (Runtime vm,const Value&,std::span<const Value> args)->Value{
                    if(args.size()!=2)return Value(-1);
                    auto input=args[0].asArrayBufferView(vm);
                    auto output=args[1].asArrayBufferView(vm);
                    return Value(face->execute(input.span(vm),output.span(vm)));
                });
        }));
}
extern "C" __attribute__((visibility("default")))
void CoreJsOnUnload(CoreJsAbiRuntime*,void*) {}
