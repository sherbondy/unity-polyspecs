#include <stdint.h>
#include <stddef.h>

int regions(int32_t *base,int32_t *middle,int32_t *tail,int n,int offset){
    if(!base||middle!=base+offset||tail!=base+n-1)return -1;
    *middle+=5;
    base[offset]*=2;
    *tail=base[offset]+1;
    return *middle+*tail;
}
int region_bytes(uint8_t *dst,uint8_t *sub,int offset){
    if(!dst||!sub||sub!=dst+offset)return -1;
    dst[offset]^=27;
    sub[1]=sub[0]-17;
    return dst[offset]+dst[offset+1];
}
int cycle(int value,int (*map)(int)){return map?map(value)+1:value;}
int context_sum(void *context,int value,int (*map)(void*,int)){
    return map?map(context,value)+map(context,value+1):0;
}
uint64_t checksum(uint16_t *s,int length){
    uint64_t result=0;
    for(int i=0;i<length;i++)result=result*31+s[i];
    return result;
}
struct Point{int32_t tag;float cost;};
void patch(struct Point *points,int n,float weight){
    for(int i=0;i<n;i++){
        points[i].tag+=i;
        points[i].cost+=weight*points[i].tag;
    }
}
int64_t sum_array(const int32_t *data,int n){
    int64_t total=0;
    for(int i=0;i<n;i++)total+=data[i];
    return total;
}
void update_ptr(void **target,void *p){*target=p;}
int32_t indirect(int32_t **ptr){return ptr&&*ptr?**ptr:-1;}
