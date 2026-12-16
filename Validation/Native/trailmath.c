#include <stdint.h>
#include <stdlib.h>
#include <string.h>
#include <errno.h>

// Portable C functions for comparing the Unity player ABI with the
// Simulator. All numeric test results have a binary representation.
typedef struct {float x,y,z;} triple;
typedef struct {triple p,v;double t;} sample;
typedef struct {int32_t valid;uint8_t flag;} flags;
#pragma pack(push,1)
typedef struct {uint8_t k;double x;uint16_t t;} packed;
#pragma pack(pop)

uint32_t scramble(uint32_t v) {return v*1664525u+1013904223u;}
int8_t invert_small(int8_t v) {return (int8_t)~(uint8_t)v;}
uint16_t blend_short(int16_t a,uint16_t b) {return (uint16_t)((uint16_t)a^b);}
uint64_t mix64(uint64_t a,int64_t mask) {return a^(uint64_t)mask;}
double weighted(double x,float k,int n) {return x*k+n;}
uint8_t negate_flag(uint8_t v) {return !v;}
int32_t negate_boolean(int32_t v) {return !v;}
flags cycle_flags(flags f) {f.valid=!f.valid;f.flag=!f.flag;return f;}
triple sum(triple a,triple b) {return (triple){a.x+b.x,a.y+b.y,a.z+b.z};}
sample advance(sample s,double t) {
    s.p=sum(s.p,(triple){s.v.x*t,s.v.y*t,s.v.z*t});
    s.t+=t;return s;
}
void integrate(sample* s,size_t count,double dt) {
    for(size_t i=0;i<count;i++)s[i]=advance(s[i],dt);
}
packed alter_packed(packed s) {s.k++;s.x=-s.x;s.t+=257;return s;}
int aliased(int* a,int* b) {
    *a+=3;*b*=4;
    return a==b;
}
void swap_values(int* x,int* y) {int a=*x;*x=*y;*y=a;}
void decompose(int n,int* whole,int* rest) {*whole=n/11;*rest=n%11;}
int shared_bytes(uint8_t* a,uint8_t* b,int n) {
    if(a!=b)return 0;
    for(int i=0;i<n;i++){a[i]=(uint8_t)(i*i+7);b[i]^=0xe3;}
    return 1;
}
int count_chars(const char* bytes){return bytes?(int)strlen(bytes):-1;}
int count_wide(const uint16_t* text){
    if(!text)return -1;
    int n=0;while(text[n])n++;return n;
}
char* echo_buffer(const char* text){
    if(!text)return NULL;
    size_t n=strlen(text)+1;
    char* copy=(char*)malloc(n);if(copy)memcpy(copy,text,n);
    return copy;
}
void upper_ascii(char* text,int capacity){
    if(!text)return;
    for(int i=0;i<capacity&&text[i];i++)
        if(text[i]>='a'&&text[i]<='z')text[i]-=32;
}
void replace_wide(uint16_t* text,int capacity){
    if(!text||capacity<4)return;
    text[0]='A';text[1]=0x6587;text[2]=0x03a9;text[3]=0;
}
int set_failure(int code) {errno=code;return -1;}
int scan(int (*map)(int),int n){
    if(!map)return -1;
    int total=0;
    for(int i=1;i<=n;i++)total+=map(i);
    return total;
}
int edit(int (*fn)(int*,float),int initial){int v=initial;int n=fn(&v,2.5f);return v+n;}
int add_memory(uint32_t* p,int n){
    int total=0;for(int i=0;i<n;i++){p[i]+=i;total+=p[i];}return total;
}
