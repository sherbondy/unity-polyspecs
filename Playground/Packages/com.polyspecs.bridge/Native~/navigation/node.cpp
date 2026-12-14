// Host tests use the same two-buffer ABI as the Lens module.
#include "bake.hpp"
#include <node_api.h>
namespace {
napi_value bake(napi_env env,napi_callback_info info) {
    napi_value args[2],result;size_t n=2;
    if(napi_get_cb_info(env,info,&n,args,nullptr,nullptr)!=napi_ok||n!=2)return nullptr;
    std::span<std::uint8_t> buf[2];
    for(int i=0;i<2;i++){
        void* address=nullptr;
        size_t size=0;
        if(napi_get_arraybuffer_info(env,args[i],&address,&size)!=napi_ok||size>16*1024*1024||(size&&!address)){
            napi_throw_type_error(env,nullptr,"Expected an input and an output ArrayBuffer");return nullptr;
        }
        buf[i]={static_cast<std::uint8_t*>(address),size};
    }
    const int response=ps::navigation::bake(buf[0],buf[1]);
    return napi_create_int32(env,response,&result)==napi_ok?result:nullptr;
}
napi_value init(napi_env env,napi_value exports) {
    napi_value method;
    if(napi_create_function(env,"bake",NAPI_AUTO_LENGTH,bake,nullptr,&method)!=napi_ok||
       napi_set_named_property(env,exports,"bake",method)!=napi_ok)return nullptr;
    return exports;
}
}
NAPI_MODULE(PolySpecsNavigationTests,init)
