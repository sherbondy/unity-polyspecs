#include "solver.hpp"
#include <node_api.h>

namespace {
using ps::cloth::World;
napi_value command(napi_env env,napi_callback_info info){
    void* opaque=nullptr;
    napi_value args[3],result;
    size_t count=3;
    if(napi_get_cb_info(env,info,&count,args,nullptr,&opaque)!=napi_ok||count!=2||!opaque){
        napi_throw_type_error(env,nullptr,"Expected two buffers");return nullptr;
    }
    std::span<uint8_t> bytes[2];
    for(int i=0;i<2;++i){
        void* ptr=nullptr;
        size_t size=0;
        if(napi_get_arraybuffer_info(env,args[i],&ptr,&size)!=napi_ok||(size&&!ptr)){
            napi_throw_type_error(env,nullptr,"Expected two ArrayBuffers");return nullptr;
        }
        bytes[i]={static_cast<uint8_t*>(ptr),size};
    }
    int code=static_cast<World*>(opaque)->execute(bytes[0],bytes[1]);
    return napi_create_int32(env,code,&result)==napi_ok?result:nullptr;
}
napi_value open(napi_env env,napi_callback_info){
    napi_value fn;
    auto world=std::make_unique<World>();
    if(napi_create_function(env,"cloth",NAPI_AUTO_LENGTH,command,world.get(),&fn)!=napi_ok||
       napi_add_finalizer(env,fn,world.get(),[](napi_env,void* w,void*){delete static_cast<World*>(w);},nullptr,nullptr)!=napi_ok)
        return nullptr;
    world.release();
    return fn;
}
napi_value init(napi_env env,napi_value exports){
    napi_value fn,version;
    if(napi_create_function(env,"openCloth",NAPI_AUTO_LENGTH,open,nullptr,&fn)!=napi_ok||
       napi_set_named_property(env,exports,"openCloth",fn)!=napi_ok||
       napi_create_int32(env,1,&version)!=napi_ok||napi_set_named_property(env,exports,"version",version)!=napi_ok)
        return nullptr;
    return exports;
}
}
NAPI_MODULE(PolySpecsClothTests,init)
