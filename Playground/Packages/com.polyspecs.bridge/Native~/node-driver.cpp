// Optional host-only test shim for the same float packets sent by a Lens.
// This target is never linked into the Simulator or device module.
#include "world.hpp"
#include "core.hpp"
#include <node_api.h>
#include <new>
#include <cstring>

namespace {
struct Delivery {
    napi_env env;
    napi_value buffer,fn;
    static int notify(void* context,std::span<uint8_t> bytes) noexcept {
        auto& d=*static_cast<Delivery*>(context);
        size_t size=0;void* address=nullptr;
        auto current=[&]{
            return napi_get_arraybuffer_info(d.env,d.buffer,&address,&size)==napi_ok&&
                address&&size>=bytes.size();
        };
        if(!current())return -1;
        std::memcpy(address,bytes.data(),bytes.size());
        napi_value self,value;double status;
        if(napi_get_undefined(d.env,&self)!=napi_ok||
           napi_call_function(d.env,self,d.fn,0,nullptr,&value)!=napi_ok||
           napi_get_value_double(d.env,value,&status)!=napi_ok||!current())return -1;
        std::memcpy(bytes.data(),address,bytes.size());
        return status==1?1:(status==0?0:-1);
    }
};
void drop(napi_env,void* ptr,void*) {delete static_cast<ps::World*>(ptr);}
napi_value call(napi_env env,napi_callback_info info) {
    napi_value args[5]{},result;size_t count=5;void* data=nullptr;
    if(napi_get_cb_info(env,info,&count,args,nullptr,&data)!=napi_ok||(count!=2&&count!=4))return nullptr;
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
    auto* world=static_cast<ps::World*>(data);
    int code;
    if(count==2)code=world->execute(buffers[0],buffers[1]);
    else{
        const size_t size=buffers[1].size();
        if(!size||size>16*1024*1024)return nullptr;
        std::unique_ptr<uint8_t[]> storage(new(std::nothrow) uint8_t[size]);
        if(!storage)return nullptr;
        Delivery delivery{env,args[2],args[3]};
        ps::ContactSink sink{&delivery,Delivery::notify};
        code=world->execute(buffers[0],{storage.get(),size},&sink);
        if(code>0){
            void* out=nullptr;size_t length=0;
            const size_t bytes=size_t(code)*4;
            if(napi_get_arraybuffer_info(env,args[1],&out,&length)!=napi_ok||!out||
               bytes>size||length<bytes)return nullptr;
            std::memcpy(out,storage.get(),bytes);
        }
    }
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
