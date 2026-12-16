#include "bridge.hpp"
#include <iostream>

using namespace poly::abi;
namespace {
void require(bool value){
    if(!value)throw std::runtime_error("Invariant failed");
}
template<class T>void rejects(T op){
    try{op();}
    catch(const std::invalid_argument&){return;}
    throw std::runtime_error("Operation was expected to fail");
}
struct Frame {
    alignas(8) std::array<uint8_t,128> data{};
    void set(size_t i,uint32_t x){std::memcpy(data.data()+4*i,&x,sizeof(x));}
    Frame(){
        set(0,Call::Magic);set(1,0);set(2,4);
        for(int i=0;i<4;i++){set(4+2*i,48+8*i);set(5+2*i,8);}
    }
};
void memory(){
    Session s;
    auto id=s.allocate(8);
    require(!s.resolve(0)&&s.save(nullptr)==0);
    auto* start=static_cast<uint8_t*>(s.resolve(id));
    require(s.save(start+3)==id+3&&s.resolve(id+5)==start+5);
    require(s.access(id+8).empty());
    rejects([&]{s.access(id+9);});
    rejects([&]{s.resolve(id+0x100000000ULL);});
    rejects([&]{s.resize(id+1,12);});
    rejects([&]{s.release(id+4);});
    rejects([&]{s.allocate(Limit);});
    start[3]=5;
    require(s.resize(id,16)==id&&s.access(id+3)[0]==5);
    require(s.resize(id,4)==id&&s.access(id+3)[0]==5);
    rejects([&]{s.access(id+5);});
    s.release(id);
    rejects([&]{s.release(id);});
    rejects([&]{s.resolve(id);});
    auto second=s.resize(0,8);
    require(second!=id);
    s.release(second);
    s.release(0);
    int external=4;
    auto opaque=s.save(&external);
    require(opaque==s.save(&external)&&s.resolve(opaque)==&external);
    rejects([&]{s.access(opaque);});
    rejects([&]{s.release(opaque);});
    rejects([&]{s.resolve(opaque+1);});
}
void frames(){
    Session s;Frame f;
    auto bad=f;bad.set(0,0);rejects([&]{Call c(s,bad.data);});
    bad=f;bad.set(2,0x7fffffff);rejects([&]{Call c(s,bad.data);});
    rejects([&]{Call c(s,Bytes(f.data).first(47));});
    auto c=Call(s,f.data);
    c.expect(3);rejects([&]{c.expect(2);});
    rejects([&]{c.slot(4);});
    rejects([&]{c.get<uint32_t>(1);});
    rejects([&]{c.result(f.data.data()+48);});
    c.put(uint64_t(29),1);
    require(c.get<uint64_t>(1)==29);
    f.set(8,57);f.set(9,7);
    require(c.pointer<uint8_t>(2)==c.pointer<uint8_t>(1)+1);
    f.set(9,6);rejects([&]{c.pointer<uint16_t>(2);});
    f.set(8,47);rejects([&]{c.slot(2);});
    f.set(8,127);rejects([&]{c.slot(2);});
    f.set(8,0);f.set(9,0);require(!c.pointer<uint8_t>(2));
    f.set(8,56);f.set(9,8);
    c.put(uint64_t(0x1122334455667788),1);
    rejects([&]{c.text<char16_t>(1);});
    rejects([&]{c.text<char>(1);});
    auto id=s.allocate(8);
    f.set(7,8|Call::Memory);c.put(id,1);
    require(c.pointer<uint64_t>(1)==s.resolve(id));
    auto h=Handles(c);
    require(h.ptr(1)==h.ptr(2));
    *h.ptr(1)=s.resolve(id+2);h.flush();require(c.get<uint64_t>(1)==id+2);
    c.put(id+1,1);rejects([&]{c.pointer<uint64_t>(1);});
    s.release(id);rejects([&]{c.pointer<uint8_t>(1);});
}
void marshal(){
    Session s;
    Frame f;f.set(2,3);f.set(1,Call::Memory+7);
    auto c=Call(s,f.data);
    auto id=s.allocate(24);
    c.put(id,1);c.put(id+11,2);
    c.memory();void* raw;
    std::memcpy(&raw,s.access(id).data(),sizeof(raw));
    require(raw==s.resolve(id+11));
    c.id=Call::Memory+6;c.put(uint64_t(0),2);c.memory();
    require(c.get<uint64_t>(2)==id+11);
    c.put(id+17,1);rejects([&]{c.memory();});
    c.id=Call::Memory+4;rejects([&]{c.memory();});
    c.id=Call::Memory+5;f.set(9,4);c.put(uint32_t(2),2);
    c.put(id+23,1);rejects([&]{c.memory();});
    c.put(uint32_t(0),2);rejects([&]{c.memory();});
    s.release(id);
}
void callbacks(){
    Session s;
    std::array<uint8_t,8> bytes{};
    int n=0;
    auto add=[](void* v,uint32_t k,Bytes data){
        *static_cast<int*>(v)+=k;data[0]++;
    };
    Callback::send(7,bytes);
    require(!bytes[0]);
    {
        Callback first(s,&n,add);
        Callback::send(2,bytes);
        require(n==2&&bytes[0]==1);
        {
            Callback inside(s,nullptr,[](void*,uint32_t,Bytes){throw std::invalid_argument("nested");});
            Callback::send(5,bytes);
            rejects([&]{inside.checkError();});
        }
        Callback::send(3,bytes);first.checkError();
        require(n==5&&bytes[0]==2);
        Callback::store(bytes.data(),&n);
        require(Callback::load(bytes.data())==&n);
    }
    require(!Callback::current);
}
}
int main(){
    memory();frames();marshal();callbacks();
    std::cout<<"Native call frames, aliases, handles, memory and reentrant delegates passed.\n";
}
