// macOS Simulator uses the same binding layout and kernel inputs as SPECS.
// Work is confined to game-owned Metal resources. Never use the viewer GPU layer.
#import <Metal/Metal.h>
#import <Foundation/Foundation.h>
#include "compute.hpp"
#include <map>

namespace ps::gpu {
namespace {
MTLPixelFormat format(uint32_t f){
    static constexpr MTLPixelFormat formats[]={MTLPixelFormatInvalid,
        MTLPixelFormatRGBA8Unorm,MTLPixelFormatRGBA32Float,MTLPixelFormatRGBA16Float,
        MTLPixelFormatR32Float,MTLPixelFormatRG32Float,MTLPixelFormatRG16Float,
        MTLPixelFormatR16Float,MTLPixelFormatR8Unorm,MTLPixelFormatRG8Unorm,
        MTLPixelFormatR32Sint,MTLPixelFormatRGBA32Sint,MTLPixelFormatR32Uint,
        MTLPixelFormatRGBA32Uint,MTLPixelFormatRGBA8Unorm_sRGB,
        MTLPixelFormatR16Unorm,MTLPixelFormatRG16Unorm,MTLPixelFormatRGBA16Unorm};
    check(f&&f<std::size(formats),"Unsupported Metal texture format");
    return formats[f];
}
MTLSamplerAddressMode wrap(uint32_t x){
    switch(x&3){
        case 0:return MTLSamplerAddressModeRepeat;
        case 2:return MTLSamplerAddressModeMirrorRepeat;
        case 3:return MTLSamplerAddressModeMirrorClampToEdge;
        default:return MTLSamplerAddressModeClampToEdge;
    }
}
void requireMetal(bool ok,NSError* error,const char* label){
    if(ok)return;
    std::string msg=label;
    if(error)msg+=" "+std::string(error.localizedDescription.UTF8String ?: "unknown error");
    throw std::runtime_error(msg);
}
struct Metal final: Device {
    id<MTLDevice> device;
    id<MTLCommandQueue> queue;
    std::map<std::string,id<MTLComputePipelineState>> pipelines;

    Metal(){
        device=MTLCreateSystemDefaultDevice();
        check(device&&device.hasUnifiedMemory,"A Metal device with unified memory is required");
        queue=[device newCommandQueue];
        check(queue!=nil,"Cannot create a Metal command queue");
    }
    id<MTLComputePipelineState> pipeline(const Dispatch& d){
        std::string key=d.info.entry;
        key.append(1,'\0');key.append(reinterpret_cast<const char*>(d.code.data()),d.code.size());
        auto it=pipelines.find(key);
        if(it!=pipelines.end())return it->second;
        NSError* error=nil;
        auto src=[[NSString alloc] initWithBytes:d.code.data() length:d.code.size() encoding:NSUTF8StringEncoding];
        check(src!=nil,"Invalid Metal source text");
        auto options=[MTLCompileOptions new];
        options.languageVersion=MTLLanguageVersion2_2;
        auto lib=[device newLibraryWithSource:src options:options error:&error];
        requireMetal(lib!=nil,error,"Metal kernel compilation failed");
        auto name=[NSString stringWithUTF8String:d.info.entry];
        check(name!=nil,"Invalid Metal entry name");
        auto kernel=[lib newFunctionWithName:name];
        check(kernel!=nil,"Metal kernel entry is missing");
        error=nil;
        auto value=[device newComputePipelineStateWithFunction:kernel error:&error];
        requireMetal(value!=nil,error,"Cannot create Metal compute pipeline");
        if(pipelines.size()>=32)pipelines.clear();
        pipelines.emplace(std::move(key),value);
        return value;
    }
    void run(Dispatch& d)override{
        @autoreleasepool {
            auto pipe=pipeline(d);
            const auto* t=d.info.threads;
            const auto* g=d.info.groups;
            check(t[0]*t[1]*t[2]<=pipe.maxTotalThreadsPerThreadgroup,"Metal kernel exceeds the threadgroup limit");
            auto cmd=[queue commandBuffer];
            auto encoder=[cmd computeCommandEncoder];
            check(encoder!=nil,"Metal compute encoder unavailable");
            [encoder setComputePipelineState:pipe];
            std::array<uint32_t,31> lengths={};
            id<MTLBuffer> buffers[MaxSlots]={};
            id<MTLTexture> images[MaxSlots]={};
            for(uint32_t i=0;i<d.info.count;i++){
                auto& s=d.slots[i];auto data=d.data[i];
                if(s.kind==Sampler){
                    auto desc=[MTLSamplerDescriptor new];
                    desc.sAddressMode=wrap(s.flags);desc.tAddressMode=wrap(s.flags>>2);desc.rAddressMode=wrap(s.flags>>4);
                    desc.minFilter=desc.magFilter=(s.flags&64)?MTLSamplerMinMagFilterLinear:MTLSamplerMinMagFilterNearest;
                    auto sampler=[device newSamplerStateWithDescriptor:desc];
                    check(sampler!=nil,"Cannot create Metal sampler");
                    [encoder setSamplerState:sampler atIndex:s.metal];
                }else if(s.texture()){
                    auto desc=[MTLTextureDescriptor new];
                    desc.textureType=(s.flags&1)?MTLTextureType3D:(s.flags&2)?MTLTextureType2DArray:MTLTextureType2D;
                    desc.arrayLength=(s.flags&2)?s.depth:1;
                    desc.pixelFormat=format(s.format);
                    desc.width=s.width;desc.height=s.height;desc.depth=(s.flags&1)?s.depth:1;
                    desc.storageMode=MTLStorageModeShared;
                    desc.usage=s.writable()?MTLTextureUsageShaderRead|MTLTextureUsageShaderWrite:MTLTextureUsageShaderRead;
                    auto image=images[i]=[device newTextureWithDescriptor:desc];
                    check(image!=nil,"Cannot allocate Metal texture");
                    auto pitch=s.width*s.pixelBytes();
                    auto region=MTLRegionMake3D(0,0,0,s.width,s.height,desc.depth);
                    for(NSUInteger j=0;j<desc.arrayLength;j++)
                        [image replaceRegion:region mipmapLevel:0 slice:j withBytes:data.data()+j*pitch*s.height bytesPerRow:pitch bytesPerImage:pitch*s.height];
                    [encoder setTexture:image atIndex:s.metal];
                }else{
                    size_t bytes=s.kind==Uniform?(data.size()+255)&~size_t(255):data.size();
                    auto storage=buffers[i]=[device newBufferWithLength:bytes options:MTLResourceStorageModeShared];
                    check(storage!=nil,"Cannot allocate Metal storage");
                    memcpy(storage.contents,data.data(),data.size());
                    lengths[s.metal]=uint32_t(data.size());
                    [encoder setBuffer:storage offset:0 atIndex:s.metal];
                }
            }
            if(d.info.sizes)[encoder setBytes:lengths.data() length:sizeof(lengths) atIndex:30];
            [encoder dispatchThreadgroups:MTLSizeMake(g[0],g[1],g[2]) threadsPerThreadgroup:MTLSizeMake(t[0],t[1],t[2])];
            [encoder endEncoding];[cmd commit];[cmd waitUntilCompleted];
            requireMetal(cmd.status==MTLCommandBufferStatusCompleted,cmd.error,"Metal compute dispatch failed");
            for(uint32_t i=0;i<d.info.count;i++){
                auto& s=d.slots[i];auto data=d.data[i];
                if(s.kind==Write)memcpy(data.data(),buffers[i].contents,data.size());
                if(s.kind==Image){
                    auto pitch=s.width*s.pixelBytes();
                    auto region=MTLRegionMake3D(0,0,0,s.width,s.height,images[i].depth);
                    for(NSUInteger j=0;j<images[i].arrayLength;j++)
                        [images[i] getBytes:data.data()+j*pitch*s.height bytesPerRow:pitch bytesPerImage:pitch*s.height fromRegion:region mipmapLevel:0 slice:j];
                }
            }
        }
    }
};
}
std::unique_ptr<Device> open(){return std::make_unique<Metal>();}
}
