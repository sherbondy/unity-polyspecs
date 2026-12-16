#pragma once

#include <algorithm>
#include <array>
#include <cerrno>
#include <cstddef>
#include <cstdint>
#include <cstdlib>
#include <cstring>
#include <exception>
#include <memory>
#include <span>
#include <stdexcept>
#include <type_traits>
#include <unordered_map>
#include <vector>

// Generated declarations are compiled with the target compiler. The wire
// format is little endian on both SPECS and the Lens Studio Simulator.
// An IntPtr is always a session capability, never a JavaScript address.
namespace poly::abi {
using Bytes=std::span<uint8_t>;
constexpr size_t Limit=16*1024*1024;
static_assert(sizeof(void*)==8);

inline void check(bool condition,const char* reason) {
    if(!condition)throw std::invalid_argument(reason);
}

class Session {
    using Range=std::vector<uint8_t>;
    struct Storage {
        void* object{};
        std::unique_ptr<Range> owned;
    };
    std::unordered_map<uint32_t,Storage> handles;
    std::unordered_map<void*,uint32_t> identity;
    uint32_t next=1;
    size_t total=0;
    uint32_t create() {
        // 20 bits for the allocation id, 32 bits for a byte offset.
        check(next<0x100000,"Native handle space exhausted");
        return next++;
    }
    Storage& entry(uint64_t key) {
        auto i=handles.find(uint32_t(key>>32));
        check(i!=handles.end(),"Invalid or expired native handle");
        return i->second;
    }
public:
    uint64_t save(void* p) {
        if(!p)return 0;
        if(auto it=identity.find(p);it!=identity.end())return uint64_t(it->second)<<32;
        // Preserve offsets returned by a plugin into a managed allocation.
        const auto address=reinterpret_cast<uintptr_t>(p);
        for(const auto& [id,data]:handles)if(data.owned){
            const auto start=reinterpret_cast<uintptr_t>(data.object);
            if(address>=start&&address-start<data.owned->size())
                return (uint64_t(id)<<32)+(address-start);
        }
        const uint32_t id=create();
        handles.emplace(id,Storage{p,{}});
        identity.emplace(p,id);
        return uint64_t(id)<<32;
    }
    uint64_t allocate(size_t bytes) {
        check(bytes<=Limit-total,"Native allocation exceeds the 16 MiB heap budget");
        const uint32_t id=create();
        auto owner=std::make_unique<Range>(std::max<size_t>(1,bytes));
        void* p=owner->data();
        check(owner->size()<=Limit-total,"Native allocation exceeds the 16 MiB heap budget");
        total+=owner->size();
        handles.emplace(id,Storage{p,std::move(owner)});
        identity.emplace(p,id);
        return uint64_t(id)<<32;
    }
    uint64_t resize(uint64_t key,size_t bytes) {
        if(!key)return allocate(bytes);
        auto& block=entry(key);
        check(block.owned&&uint32_t(key)==0,"Reallocate requires an allocation base");
        bytes=std::max<size_t>(1,bytes);
        size_t old=block.owned->size();
        check(bytes<=Limit-total+old,"Reallocation exceeds the 16 MiB heap budget");
        auto nextBlock=std::make_unique<Range>(bytes);
        std::memcpy(nextBlock->data(),block.object,std::min(old,bytes));
        identity.erase(block.object);
        total=total-old+bytes;
        block.owned=std::move(nextBlock);
        block.object=block.owned->data();
        identity.emplace(block.object,uint32_t(key>>32));
        return key;
    }
    void release(uint64_t key) {
        if(!key)return;
        auto& block=entry(key);
        check(block.owned&&uint32_t(key)==0,"Free requires an allocation base");
        total-=block.owned->size();
        identity.erase(block.object);
        handles.erase(uint32_t(key>>32));
    }
    Bytes access(uint64_t key) {
        auto& block=entry(key);
        check(bool(block.owned),"Marshal memory access requires an allocation from this runtime");
        const auto offset=uint32_t(key);
        check(offset<=block.owned->size(),"Native pointer outside allocation");
        return Bytes(*block.owned).subspan(offset);
    }
    void* resolve(uint64_t key) {
        if(!key)return nullptr;
        auto& block=entry(key);
        if(block.owned)return access(key).data();
        check(uint32_t(key)==0,"An opaque handle does not support pointer arithmetic");
        return block.object;
    }
};

struct Call {
    Session& session;
    Bytes raw;
    uint32_t id,count;
    static constexpr uint32_t Magic=0x31505350;
    static constexpr uint32_t Memory=0x80000000;

    explicit Call(Session& ctx,Bytes frame):session(ctx),raw(frame) {
        check(raw.size()>=16&&raw.size()<=Limit,"Invalid native frame size");
        check(word(0)==Magic,"Incompatible native frame protocol");
        id=word(1);count=word(2);
        check(count<=65535&&raw.size()>=16+count*8,"Invalid native argument count");
        check(reinterpret_cast<uintptr_t>(raw.data())%8==0,"Unaligned native frame");
    }
    uint32_t word(size_t index)const{
        uint32_t n;
        std::memcpy(&n,raw.data()+4*index,4);
        return n;
    }
    void saveError(int code){
        static_assert(sizeof(int)==4);
        std::memcpy(raw.data()+12,&code,4);
    }
    void expect(uint32_t n)const{
        check(count==n+1,"Native argument count mismatch");
    }
    Bytes slot(uint32_t i)const{
        check(i<count,"Missing native argument");
        uint32_t pos=word(4+i*2),len=word(5+i*2)&0x7fffffff;
        if(!pos&&!len)return {};
        check(pos>=16+8*count&&pos<raw.size()&&len<=raw.size()-pos,"Native argument outside the call frame");
        return raw.subspan(pos,len);
    }
    template<class T>T get(uint32_t i)const{
        static_assert(std::is_trivially_copyable_v<T>);
        auto bytes=slot(i);
        check(bytes.size()==sizeof(T),"Native argument has the wrong width");
        T v;
        std::memcpy(&v,bytes.data(),sizeof(T));
        return v;
    }
    template<class T>void put(T v,uint32_t i=0)const{
        static_assert(std::is_trivially_copyable_v<T>);
        auto bytes=slot(i);
        check(bytes.size()==sizeof(T),"Native output has the wrong width");
        std::memcpy(bytes.data(),&v,sizeof(T));
    }
    template<class T>T* ptr(uint32_t i,bool optional=false,size_t minimum=1)const{
        auto bytes=slot(i);
        if(!bytes.data()&&optional&&!minimum)return nullptr;
        check(bytes.data()&&bytes.size()%sizeof(T)==0&&bytes.size()/sizeof(T)>=minimum&&
            reinterpret_cast<uintptr_t>(bytes.data())%alignof(T)==0,"Invalid native reference or array length");
        return reinterpret_cast<T*>(bytes.data());
    }
    template<class T>T* text(uint32_t i)const{
        T* data=ptr<T>(i,true,0);
        if(data){
            const auto n=slot(i).size()/sizeof(T);
            check(n&&data[n-1]==0,"Unterminated native string");
        }
        return data;
    }
    void* handle(uint32_t i)const{return session.resolve(get<uint64_t>(i));}
    // The high flag marks a session token. Otherwise the argument is
    // inline storage, which may begin part way through another argument.
    template<class T>T* pointer(uint32_t i)const {
        check(i<count,"Missing native pointer");
        if((word(5+i*2)&Memory)==0)return ptr<T>(i,true,0);
        auto value=static_cast<T*>(handle(i));
        check(reinterpret_cast<uintptr_t>(value)%alignof(T)==0,"Unaligned native pointer");
        return value;
    }
    void result(void* p)const{
        const auto address=reinterpret_cast<uintptr_t>(p);
        const auto start=reinterpret_cast<uintptr_t>(raw.data());
        check(!p||address<start||address-start>=raw.size(),"A plugin returned a temporary argument address");
        put(session.save(p));
    }
    template<class T>void stringResult(T* p,std::vector<uint8_t>& string)const{
        if(!p){put(uint32_t(0));return;}
        const auto address=reinterpret_cast<uintptr_t>(p);
        const auto start=reinterpret_cast<uintptr_t>(raw.data());
        check(address<start||address-start>=raw.size(),"A returned string must be separately allocated");
        // P/Invoke frees LPStr/LPWStr results with the platform C allocator.
        std::unique_ptr<T,decltype(&std::free)> owned(p,&std::free);
        size_t n=0;
        while(n<Limit/sizeof(T)&&p[n])++n;
        check(n<Limit/sizeof(T),"Native string exceeds the bridge budget");
        put(uint32_t(n*sizeof(T)+1));
        string.resize(n*sizeof(T));
        if(n)std::memcpy(string.data(),p,string.size());
    }

    void memory(){
        switch(id-Memory){
            case 0:expect(1);put(session.allocate(get<uint32_t>(1)));break;
            case 1:expect(1);session.release(get<uint64_t>(1));break;
            case 2:expect(2);put(session.resize(get<uint64_t>(1),get<uint32_t>(2)));break;
            case 3:case 4:{
                expect(2);auto mem=session.access(get<uint64_t>(1));auto frame=slot(2);
                check(frame.size()<=mem.size(),"Native copy exceeds its allocation");
                if(frame.size()){
                    if(id==Memory+3)std::memcpy(frame.data(),mem.data(),frame.size());
                    else std::memcpy(mem.data(),frame.data(),frame.size());
                }
                break;
            }
            case 5:{
                expect(2);auto mem=session.access(get<uint64_t>(1));
                const uint32_t width=get<uint32_t>(2);
                check(width==1||width==2,"Invalid native character size");
                size_t n=0;
                while(n+width<=mem.size()&&(mem[n]||(width==2&&mem[n+1])))n+=width;
                check(n+width<=mem.size(),"Native string terminator outside allocation");
                put(uint32_t(n));
                break;
            }
            case 6:case 7:{
                expect(2);auto mem=session.access(get<uint64_t>(1));auto frame=slot(2);
                check(frame.size()<=mem.size()&&frame.size()%sizeof(void*)==0,
                    "Pointer copy exceeds its allocation");
                for(size_t offset=0;offset<frame.size();offset+=sizeof(void*)){
                    uint64_t token;
                    void* ptr;
                    if(id==Memory+6){
                        std::memcpy(&ptr,mem.data()+offset,sizeof(ptr));
                        token=session.save(ptr);
                        std::memcpy(frame.data()+offset,&token,sizeof(token));
                    }else{
                        std::memcpy(&token,frame.data()+offset,sizeof(token));
                        ptr=session.resolve(token);
                        std::memcpy(mem.data()+offset,&ptr,sizeof(ptr));
                    }
                }
                break;
            }
            default:throw std::invalid_argument("Unknown Marshal operation");
        }
    }
};

// Store handles in stable cells, including two ref arguments that
// designate the same managed slot. Do not expose process addresses.
struct Handles {
    Call& call;
    struct Cell {uint32_t slot;void* value;};
    std::unordered_map<uint8_t*,Cell> values;
    explicit Handles(Call& invocation):call(invocation){}
    void** ptr(uint32_t slot) {
        auto address=call.slot(slot).data();
        auto it=values.try_emplace(address,Cell{slot,call.handle(slot)}).first;
        return &it->second.value;
    }
    void flush() {
        for(auto& [p,item]:values){
            auto address=reinterpret_cast<uintptr_t>(item.value);
            auto first=reinterpret_cast<uintptr_t>(call.raw.data());
            check(!item.value||address<first||address-first>=call.raw.size(),"A plugin retained its arguments");
            call.put(call.session.save(item.value),item.slot);
        }
    }
};

// Only explicit, synchronous delegates get a trampoline. Each call has
// its own thread-local stack entry, including a re-entrant call made by
// managed code inside a callback. A native worker cannot enter CoreJS.
struct Callback {
    using Invoke=void(*)(void*,uint32_t,Bytes);
    static inline thread_local Callback* current=nullptr;
    Callback* previous;
    void* environment;
    Invoke invoke;
    std::exception_ptr failure;

    Session& session;
    Callback(Session& owner,void* p,Invoke f):previous(current),environment(p),invoke(f),session(owner){current=this;}
    ~Callback(){current=previous;}
    Callback(const Callback&)=delete;
    void checkError()const{if(failure)std::rethrow_exception(failure);}
    static void store(uint8_t* dst,void* ptr) noexcept {
        if(!current||current->failure)return;
        try{
            uint64_t token=current->session.save(ptr);
            std::memcpy(dst,&token,sizeof(token));
        }catch(...){current->failure=std::current_exception();}
    }
    static void* load(const uint8_t* src) noexcept {
        if(!current||current->failure)return nullptr;
        try{
            uint64_t token;
            std::memcpy(&token,src,sizeof(token));
            return current->session.resolve(token);
        }catch(...){current->failure=std::current_exception();return nullptr;}
    }
    static void send(uint32_t slot,Bytes frame) noexcept {
        auto link=current;
        if(!link||link->failure)return;
        try{link->invoke(link->environment,slot,frame);}
        catch(...){link->failure=std::current_exception();}
    }
};
}
