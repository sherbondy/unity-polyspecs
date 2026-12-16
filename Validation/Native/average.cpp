#include <cstdint>
#include <new>

namespace {
struct MovingAverage {
    int64_t sum=0;
    uint32_t count=0;
    double Add(int32_t n){sum+=n;return double(sum)/++count;}
};
}

extern "C" {
void* begin_average(){return new(std::nothrow) MovingAverage();}
double push_sample(void* handle,int32_t sample){return static_cast<MovingAverage*>(handle)->Add(sample);}
void* same_average(void* handle){return handle;}
void end_average(void** handle){
    delete static_cast<MovingAverage*>(*handle);
    *handle=nullptr;
}
}
