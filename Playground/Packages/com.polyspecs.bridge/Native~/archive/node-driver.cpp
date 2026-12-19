// Offline bundle verification. This module uses the Lens codec on the host
// so the Unity player can read the exact output of the archive writer.
#include <node_api.h>
#include "codec.hpp"
namespace {
template<auto operation>
napi_value invoke(napi_env env,napi_callback_info info){
    napi_value args[3],result;
    size_t count=3;
    if(napi_get_cb_info(env,info,&count,args,nullptr,nullptr)!=napi_ok||count!=2){
        napi_throw_type_error(env,nullptr,"Expected source and destination buffers");
        return nullptr;
    }
    ps::archive::Bytes buffers[2];
    for(unsigned i=0;i<2;i++){
        size_t n=0,offset=0;
        void* p=nullptr;
        napi_typedarray_type type;
        if(napi_get_typedarray_info(env,args[i],&type,&n,&p,nullptr,&offset)!=napi_ok||
            type!=napi_uint8_array||(n&&!p)){
            napi_throw_type_error(env,nullptr,"Expected Uint8Array");
            return nullptr;
        }
        buffers[i]=ps::archive::Bytes(static_cast<uint8_t*>(p),n);
    }
    if(napi_create_int32(env,operation(buffers[0],buffers[1]),&result)!=napi_ok)return nullptr;
    return result;
}
}
NAPI_MODULE_INIT(){
    const napi_property_descriptor functions[]={
#define CODEC(x) {#x,nullptr,invoke<ps::archive::x>,nullptr,nullptr,nullptr,napi_default,nullptr}
        CODEC(crc),CODEC(lzma),CODEC(lz4),CODEC(pack),CODEC(hash)
#undef CODEC
    };
    if(napi_define_properties(env,exports,sizeof(functions)/sizeof(*functions),functions)!=napi_ok)return nullptr;
    return exports;
}
