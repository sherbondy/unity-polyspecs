// Private replay driver. The Lens uses binding.cpp and the same buffer ABI.
#include "face.hpp"
#include <node_api.h>
namespace {
napi_value query(napi_env env,napi_callback_info info){
    napi_value args[2],result;size_t n=2;void* state=nullptr;
    if(napi_get_cb_info(env,info,&n,args,nullptr,&state)!=napi_ok||n!=2||!state)return nullptr;
    std::span<std::uint8_t> buf[2];
    for(int i=0;i<2;i++){
        void* address=nullptr;
        size_t size=0;
        if(napi_get_arraybuffer_info(env,args[i],&address,&size)!=napi_ok||size>32*1024*1024||(size&&!address)){
            napi_throw_type_error(env,nullptr,"Expected bounded input and output ArrayBuffers");return nullptr;
        }
        buf[i]={static_cast<std::uint8_t*>(address),size};
    }
    const int response=static_cast<ps::text::Face*>(state)->execute(buf[0],buf[1]);
    return napi_create_int32(env,response,&result)==napi_ok?result:nullptr;
}
void close(napi_env,void* p,void*){delete static_cast<ps::text::Face*>(p);}
napi_value open(napi_env env,napi_callback_info){
    napi_value fn;
    auto state=std::make_unique<ps::text::Face>();
    if(napi_create_function(env,"query",NAPI_AUTO_LENGTH,query,state.get(),&fn)!=napi_ok||
        napi_add_finalizer(env,fn,state.get(),close,nullptr,nullptr)!=napi_ok)return nullptr;
    state.release();
    return fn;
}
napi_value init(napi_env env,napi_value exports){
    napi_value fn;
    if(napi_create_function(env,"openFace",NAPI_AUTO_LENGTH,open,nullptr,&fn)!=napi_ok||
       napi_set_named_property(env,exports,"openFace",fn)!=napi_ok)return nullptr;
    return exports;
}
}
NAPI_MODULE(PolySpecsTextTests,init)
