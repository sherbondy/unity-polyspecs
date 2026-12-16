// Optional host-only test shim for the same float packets sent by a Lens.
// This target is never linked into the Simulator or device module.
#include "world.hpp"
#include "core.hpp"
#include <node_api.h>
#include <new>

namespace {
void drop(napi_env,void* ptr,void*) {delete static_cast<ps::World*>(ptr);}
napi_value call(napi_env env,napi_callback_info info) {
    napi_value args[2],result;size_t count=2;void* data=nullptr;
    if(napi_get_cb_info(env,info,&count,args,nullptr,&data)!=napi_ok||count!=2)return nullptr;
    std::span<std::uint8_t> buffers[2];
    for(unsigned i=0;i<2;i++) {
        size_t size=0;void* address=nullptr;
        if(napi_get_arraybuffer_info(env,args[i],&address,&size)!=napi_ok ||
           size>64*1024*1024 || (size&&!address)){
            napi_throw_type_error(env,nullptr,"Expected two ArrayBuffers");
            return nullptr;
        }
        buffers[i]={static_cast<std::uint8_t*>(address),size};
    }
    if(!data){
        const bool ok=ps::arc(buffers[0],buffers[1]);
        return napi_get_boolean(env,ok,&result)==napi_ok?result:nullptr;
    }
    auto code=static_cast<ps::World*>(data)->execute(buffers[0],buffers[1]);
    return napi_create_int32(env,code,&result)==napi_ok?result:nullptr;
}
napi_value create(napi_env env,napi_callback_info) {
    napi_value fn;
    auto* state=new(std::nothrow) ps::World();
    if(!state || napi_create_function(env,"execute",NAPI_AUTO_LENGTH,call,state,&fn)!=napi_ok ||
       napi_add_finalizer(env,fn,state,drop,nullptr,nullptr)!=napi_ok) {
        delete state;
        napi_throw_error(env,nullptr,"Could not create a physics world");
        return nullptr;
    }
    return fn;
}
napi_value init(napi_env env,napi_value exports) {
    napi_value factory;
    if(napi_create_function(env,"arc",NAPI_AUTO_LENGTH,call,nullptr,&factory)!=napi_ok||
       napi_set_named_property(env,exports,"arc",factory)!=napi_ok)return nullptr;
    if(napi_create_function(env,"openPhysics3D",NAPI_AUTO_LENGTH,create,nullptr,&factory)!=napi_ok||
       napi_set_named_property(env,exports,"openPhysics3D",factory)!=napi_ok)return nullptr;
    return exports;
}
}
NAPI_MODULE(PolySpecsNativeTests,init)
