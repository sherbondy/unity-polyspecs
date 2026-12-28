// Offscreen compute for the ARM64 NDK. It owns its instance, queue, pipeline
// cache and resources. No access to swapchains or the physical viewer.
#include "compute.hpp"
#include <vulkan/vulkan.h>
#include <map>
#include <utility>

namespace ps::gpu {
namespace {
void succeeded(VkResult result,const char* operation){
    if(result!=VK_SUCCESS)throw std::runtime_error(std::string(operation)+" failed (Vulkan "+std::to_string(result)+")");
}
VkFormat format(uint32_t f){
    static constexpr VkFormat formats[]={VK_FORMAT_UNDEFINED,VK_FORMAT_R8G8B8A8_UNORM,
        VK_FORMAT_R32G32B32A32_SFLOAT,VK_FORMAT_R16G16B16A16_SFLOAT,VK_FORMAT_R32_SFLOAT,
        VK_FORMAT_R32G32_SFLOAT,VK_FORMAT_R16G16_SFLOAT,VK_FORMAT_R16_SFLOAT,VK_FORMAT_R8_UNORM,
        VK_FORMAT_R8G8_UNORM,VK_FORMAT_R32_SINT,VK_FORMAT_R32G32B32A32_SINT,VK_FORMAT_R32_UINT,
        VK_FORMAT_R32G32B32A32_UINT,VK_FORMAT_R8G8B8A8_SRGB,
        VK_FORMAT_R16_UNORM,VK_FORMAT_R16G16_UNORM,VK_FORMAT_R16G16B16A16_UNORM};
    check(f&&f<std::size(formats),"Unsupported Vulkan texture format");
    return formats[f];
}
VkDescriptorType type(uint32_t k){
    static constexpr VkDescriptorType kinds[]={VK_DESCRIPTOR_TYPE_UNIFORM_BUFFER,
        VK_DESCRIPTOR_TYPE_STORAGE_BUFFER,VK_DESCRIPTOR_TYPE_STORAGE_BUFFER,VK_DESCRIPTOR_TYPE_SAMPLED_IMAGE,
        VK_DESCRIPTOR_TYPE_STORAGE_IMAGE,VK_DESCRIPTOR_TYPE_SAMPLER};
    check(k<std::size(kinds),"Unsupported Vulkan descriptor");
    return kinds[k];
}
VkSamplerAddressMode wrap(uint32_t x){
    switch(x&3){
        case 0:return VK_SAMPLER_ADDRESS_MODE_REPEAT;
        case 2:return VK_SAMPLER_ADDRESS_MODE_MIRRORED_REPEAT;
        case 3:throw std::runtime_error("MirrorOnce requires optional sampler support");
        default:return VK_SAMPLER_ADDRESS_MODE_CLAMP_TO_EDGE;
    }
}
struct Pipeline{
    VkDevice device{};
    VkDescriptorSetLayout set{};
    VkPipelineLayout layout{};
    VkPipeline pipe{};
    VkShaderModule module{};
    ~Pipeline(){
        vkDestroyPipeline(device,pipe,nullptr);
        vkDestroyPipelineLayout(device,layout,nullptr);
        vkDestroyDescriptorSetLayout(device,set,nullptr);
        vkDestroyShaderModule(device,module,nullptr);
    }
};
struct Resource{
    VkDevice device{};
    VkBuffer buffer{};
    VkDeviceMemory storage{},pixels{};
    VkImage image{};
    VkImageView view{};
    VkSampler sampler{};
    void* mapped{};
    VkBufferImageCopy region{};
    VkDescriptorImageInfo binding{};
    VkDescriptorBufferInfo memory{};
    ~Resource(){
        if(!device)return;
        if(mapped)vkUnmapMemory(device,storage);
        vkDestroySampler(device,sampler,nullptr);
        vkDestroyImageView(device,view,nullptr);
        vkDestroyImage(device,image,nullptr);
        vkDestroyBuffer(device,buffer,nullptr);
        vkFreeMemory(device,pixels,nullptr);
        vkFreeMemory(device,storage,nullptr);
    }
};
struct Batch{
    VkDevice device{};
    VkDescriptorPool pool{};
    VkCommandPool commands{};
    VkFence fence{};
    std::array<Resource,MaxSlots> items;
    ~Batch(){
        vkDestroyFence(device,fence,nullptr);
        vkDestroyCommandPool(device,commands,nullptr);
        vkDestroyDescriptorPool(device,pool,nullptr);
    }
};
struct Vulkan final:Device{
    VkInstance instance{};
    VkPhysicalDevice gpu{};
    VkPhysicalDeviceMemoryProperties memory{};
    VkPhysicalDeviceLimits limits{};
    VkDevice device{};
    uint32_t family=~0u;
    VkQueue queue{};
    std::map<std::string,std::unique_ptr<Pipeline>> cache;

    ~Vulkan(){
        if(device){
            vkDeviceWaitIdle(device);
            cache.clear();
            vkDestroyDevice(device,nullptr);
        }
        if(instance)vkDestroyInstance(instance,nullptr);
    }
    void initialize(){
        VkApplicationInfo app{VK_STRUCTURE_TYPE_APPLICATION_INFO};
        app.pApplicationName="PolySpecs";app.apiVersion=VK_API_VERSION_1_1;
        VkInstanceCreateInfo ci{VK_STRUCTURE_TYPE_INSTANCE_CREATE_INFO};
        ci.pApplicationInfo=&app;
        succeeded(vkCreateInstance(&ci,nullptr,&instance),"Create instance");
        uint32_t n=0;
        succeeded(vkEnumeratePhysicalDevices(instance,&n,nullptr),"Query devices");
        check(n!=0,"No Vulkan device");
        std::vector<VkPhysicalDevice> devices(n);
        succeeded(vkEnumeratePhysicalDevices(instance,&n,devices.data()),"Enumerate devices");
        for(auto candidate:devices){
            VkPhysicalDeviceProperties properties{};
            vkGetPhysicalDeviceProperties(candidate,&properties);
            if(properties.apiVersion<VK_API_VERSION_1_1)continue;
            vkGetPhysicalDeviceQueueFamilyProperties(candidate,&n,nullptr);
            std::vector<VkQueueFamilyProperties> groups(n);
            vkGetPhysicalDeviceQueueFamilyProperties(candidate,&n,groups.data());
            for(uint32_t i=0;i<n;i++)if(groups[i].queueCount&&(groups[i].queueFlags&VK_QUEUE_COMPUTE_BIT)){
                gpu=candidate;limits=properties.limits;family=i;break;
            }
            if(gpu)break;
        }
        check(gpu!=VK_NULL_HANDLE,"Vulkan 1.1 compute queue unavailable");
        vkGetPhysicalDeviceMemoryProperties(gpu,&memory);
        float priority=.5f;
        VkDeviceQueueCreateInfo q{VK_STRUCTURE_TYPE_DEVICE_QUEUE_CREATE_INFO};
        q.queueFamilyIndex=family;q.queueCount=1;q.pQueuePriorities=&priority;
        VkDeviceCreateInfo info{VK_STRUCTURE_TYPE_DEVICE_CREATE_INFO};
        info.queueCreateInfoCount=1;info.pQueueCreateInfos=&q;
        VkPhysicalDeviceFeatures caps{},required{};
        vkGetPhysicalDeviceFeatures(gpu,&caps);
        check(caps.robustBufferAccess,"Vulkan robust buffer access unavailable");
        required.robustBufferAccess=VK_TRUE;
        required.shaderStorageImageExtendedFormats=caps.shaderStorageImageExtendedFormats;
        info.pEnabledFeatures=&required;
        const char* scalar=VK_EXT_SCALAR_BLOCK_LAYOUT_EXTENSION_NAME;
        succeeded(vkEnumerateDeviceExtensionProperties(gpu,nullptr,&n,nullptr),"Query device extensions");
        std::vector<VkExtensionProperties> extensions(n);
        succeeded(vkEnumerateDeviceExtensionProperties(gpu,nullptr,&n,extensions.data()),"Enumerate device extensions");
        VkPhysicalDeviceScalarBlockLayoutFeatures layout{VK_STRUCTURE_TYPE_PHYSICAL_DEVICE_SCALAR_BLOCK_LAYOUT_FEATURES};
        for(auto& e:extensions)if(!std::strcmp(e.extensionName,scalar)){
            VkPhysicalDeviceFeatures2 features{VK_STRUCTURE_TYPE_PHYSICAL_DEVICE_FEATURES_2};
            features.pNext=&layout;
            vkGetPhysicalDeviceFeatures2(gpu,&features);
            if(layout.scalarBlockLayout){
                info.pNext=&layout;
                info.enabledExtensionCount=1;info.ppEnabledExtensionNames=&scalar;
            }
            break;
        }
        succeeded(vkCreateDevice(gpu,&info,nullptr,&device),"Create compute device");
        vkGetDeviceQueue(device,family,0,&queue);
    }
    VkDeviceMemory allocate(VkMemoryRequirements req,VkMemoryPropertyFlags flags){
        VkMemoryAllocateInfo info{VK_STRUCTURE_TYPE_MEMORY_ALLOCATE_INFO};
        info.allocationSize=req.size;
        for(uint32_t i=0;i<memory.memoryTypeCount;i++){
            if(!(req.memoryTypeBits&(1u<<i))||(memory.memoryTypes[i].propertyFlags&flags)!=flags)continue;
            info.memoryTypeIndex=i;
            VkDeviceMemory storage{};
            succeeded(vkAllocateMemory(device,&info,nullptr,&storage),"Allocate compute memory");
            return storage;
        }
        throw std::runtime_error("No compatible compute storage");
    }
    Pipeline& prepare(Dispatch& d){
        check(d.code.size()>=20&&d.code.size()%4==0,"Invalid SPIR-V length");
        std::string key=d.info.entry;
        key.push_back(0);
        key.append(reinterpret_cast<const char*>(d.code.data()),d.code.size());
        std::vector<VkDescriptorSetLayoutBinding> slots;
        for(uint32_t i=0;i<d.info.count;i++){
            auto& s=d.slots[i];
            slots.push_back({s.binding,type(s.kind),1,VK_SHADER_STAGE_COMPUTE_BIT,nullptr});
            key.append(reinterpret_cast<const char*>(&s),8);
        }
        if(auto it=cache.find(key);it!=cache.end())return *it->second;
        auto p=std::make_unique<Pipeline>();p->device=device;
        std::vector<uint32_t> words(d.code.size()/4);
        std::memcpy(words.data(),d.code.data(),d.code.size());
        check(words[0]==0x07230203u,"Invalid SPIR-V module");
        VkShaderModuleCreateInfo mod{VK_STRUCTURE_TYPE_SHADER_MODULE_CREATE_INFO};
        mod.codeSize=d.code.size();mod.pCode=words.data();
        succeeded(vkCreateShaderModule(device,&mod,nullptr,&p->module),"Create kernel module");
        VkDescriptorSetLayoutCreateInfo desc{VK_STRUCTURE_TYPE_DESCRIPTOR_SET_LAYOUT_CREATE_INFO};
        desc.bindingCount=d.info.count;desc.pBindings=slots.data();
        succeeded(vkCreateDescriptorSetLayout(device,&desc,nullptr,&p->set),"Create resource layout");
        VkPipelineLayoutCreateInfo layout{VK_STRUCTURE_TYPE_PIPELINE_LAYOUT_CREATE_INFO};
        layout.setLayoutCount=1;layout.pSetLayouts=&p->set;
        succeeded(vkCreatePipelineLayout(device,&layout,nullptr,&p->layout),"Create pipeline layout");
        VkComputePipelineCreateInfo ci{VK_STRUCTURE_TYPE_COMPUTE_PIPELINE_CREATE_INFO};
        ci.stage.sType=VK_STRUCTURE_TYPE_PIPELINE_SHADER_STAGE_CREATE_INFO;
        ci.stage.stage=VK_SHADER_STAGE_COMPUTE_BIT;ci.stage.module=p->module;ci.stage.pName=d.info.entry;
        ci.layout=p->layout;
        succeeded(vkCreateComputePipelines(device,VK_NULL_HANDLE,1,&ci,nullptr,&p->pipe),"Create compute pipeline");
        if(cache.size()>=32)cache.clear();
        return *cache.emplace(std::move(key),std::move(p)).first->second;
    }
    void createResource(Resource& r,Slot s,Bytes input){
        r.device=device;
        if(s.kind==Sampler){
            VkSamplerCreateInfo ci{VK_STRUCTURE_TYPE_SAMPLER_CREATE_INFO};
            ci.magFilter=ci.minFilter=(s.flags&64)?VK_FILTER_LINEAR:VK_FILTER_NEAREST;
            ci.addressModeU=wrap(s.flags);ci.addressModeV=wrap(s.flags>>2);ci.addressModeW=wrap(s.flags>>4);
            succeeded(vkCreateSampler(device,&ci,nullptr,&r.sampler),"Create sampler");
            r.binding.sampler=r.sampler;
            return;
        }
        VkBufferCreateInfo ci{VK_STRUCTURE_TYPE_BUFFER_CREATE_INFO};
        ci.size=input.size();
        ci.usage=s.texture()?VK_BUFFER_USAGE_TRANSFER_SRC_BIT|VK_BUFFER_USAGE_TRANSFER_DST_BIT:
            s.kind==Uniform?VK_BUFFER_USAGE_UNIFORM_BUFFER_BIT:VK_BUFFER_USAGE_STORAGE_BUFFER_BIT;
        check(s.kind!=Uniform||ci.size<=limits.maxUniformBufferRange,"Uniform exceeds device limit");
        check(s.kind==Uniform||ci.size<=limits.maxStorageBufferRange,"Storage exceeds device limit");
        succeeded(vkCreateBuffer(device,&ci,nullptr,&r.buffer),"Create kernel buffer");
        VkMemoryRequirements req{};
        vkGetBufferMemoryRequirements(device,r.buffer,&req);
        r.storage=allocate(req,VK_MEMORY_PROPERTY_HOST_VISIBLE_BIT|VK_MEMORY_PROPERTY_HOST_COHERENT_BIT);
        succeeded(vkBindBufferMemory(device,r.buffer,r.storage,0),"Bind kernel memory");
        succeeded(vkMapMemory(device,r.storage,0,ci.size,0,&r.mapped),"Map kernel buffer");
        std::memcpy(r.mapped,input.data(),input.size());
        r.memory={r.buffer,0,ci.size};
        if(!s.texture())return;
        VkImageCreateInfo image{VK_STRUCTURE_TYPE_IMAGE_CREATE_INFO};
        image.imageType=(s.flags&1)?VK_IMAGE_TYPE_3D:VK_IMAGE_TYPE_2D;
        image.format=format(s.format);
        image.extent={s.width,s.height,(s.flags&1)?s.depth:1u};
        image.arrayLayers=(s.flags&2)?s.depth:1;image.mipLevels=1;image.samples=VK_SAMPLE_COUNT_1_BIT;
        image.usage=VK_IMAGE_USAGE_TRANSFER_DST_BIT|VK_IMAGE_USAGE_TRANSFER_SRC_BIT|
            (s.writable()?VK_IMAGE_USAGE_STORAGE_BIT:VK_IMAGE_USAGE_SAMPLED_BIT);
        VkFormatProperties features{};
        vkGetPhysicalDeviceFormatProperties(gpu,image.format,&features);
        check(features.optimalTilingFeatures&(s.writable()?VK_FORMAT_FEATURE_STORAGE_IMAGE_BIT:VK_FORMAT_FEATURE_SAMPLED_IMAGE_BIT),
              "Image format unsupported by the compute device");
        succeeded(vkCreateImage(device,&image,nullptr,&r.image),"Create compute image");
        vkGetImageMemoryRequirements(device,r.image,&req);
        r.pixels=allocate(req,VK_MEMORY_PROPERTY_DEVICE_LOCAL_BIT);
        succeeded(vkBindImageMemory(device,r.image,r.pixels,0),"Bind image");
        VkImageViewCreateInfo view{VK_STRUCTURE_TYPE_IMAGE_VIEW_CREATE_INFO};
        view.image=r.image;view.format=image.format;
        view.viewType=(s.flags&1)?VK_IMAGE_VIEW_TYPE_3D:(s.flags&2)?VK_IMAGE_VIEW_TYPE_2D_ARRAY:VK_IMAGE_VIEW_TYPE_2D;
        view.subresourceRange={VK_IMAGE_ASPECT_COLOR_BIT,0,1,0,image.arrayLayers};
        succeeded(vkCreateImageView(device,&view,nullptr,&r.view),"Create image view");
        r.binding.imageView=r.view;r.binding.imageLayout=VK_IMAGE_LAYOUT_GENERAL;
        r.region.imageSubresource={VK_IMAGE_ASPECT_COLOR_BIT,0,0,image.arrayLayers};
        r.region.imageExtent=image.extent;
    }
    static void transition(VkCommandBuffer cmd,Resource& r,VkImageLayout before,VkImageLayout after,
            VkPipelineStageFlags src,VkPipelineStageFlags dst,VkAccessFlags read,VkAccessFlags write){
        VkImageMemoryBarrier b{VK_STRUCTURE_TYPE_IMAGE_MEMORY_BARRIER};
        b.oldLayout=before;b.newLayout=after;b.image=r.image;
        b.srcAccessMask=read;b.dstAccessMask=write;
        b.srcQueueFamilyIndex=b.dstQueueFamilyIndex=VK_QUEUE_FAMILY_IGNORED;
        b.subresourceRange={VK_IMAGE_ASPECT_COLOR_BIT,0,1,0,r.region.imageSubresource.layerCount};
        vkCmdPipelineBarrier(cmd,src,dst,0,0,nullptr,0,nullptr,1,&b);
    }
    void run(Dispatch& d)override{
        const auto* t=d.info.threads;const auto* g=d.info.groups;
        check(t[0]*t[1]*t[2]<=limits.maxComputeWorkGroupInvocations,"Kernel exceeds the device threadgroup limit");
        for(int i=0;i<3;i++)
            check(t[i]<=limits.maxComputeWorkGroupSize[i]&&g[i]<=limits.maxComputeWorkGroupCount[i],
                "Dispatch exceeds device dimensions");
        auto& p=prepare(d);
        Batch b{};b.device=device;
        VkDescriptorPoolCreateInfo pool{VK_STRUCTURE_TYPE_DESCRIPTOR_POOL_CREATE_INFO};
        pool.maxSets=1;
        std::map<VkDescriptorType,uint32_t> counts;
        for(uint32_t i=0;i<d.info.count;i++)counts[type(d.slots[i].kind)]++;
        std::vector<VkDescriptorPoolSize> sizes;
        for(auto [kind,count]:counts)sizes.push_back({kind,count});
        pool.poolSizeCount=uint32_t(sizes.size());pool.pPoolSizes=sizes.data();
        succeeded(vkCreateDescriptorPool(device,&pool,nullptr,&b.pool),"Create resource pool");
        VkDescriptorSetAllocateInfo alloc{VK_STRUCTURE_TYPE_DESCRIPTOR_SET_ALLOCATE_INFO};
        alloc.descriptorPool=b.pool;alloc.descriptorSetCount=1;alloc.pSetLayouts=&p.set;
        VkDescriptorSet set{};
        succeeded(vkAllocateDescriptorSets(device,&alloc,&set),"Allocate descriptor set");
        VkCommandPoolCreateInfo setup{VK_STRUCTURE_TYPE_COMMAND_POOL_CREATE_INFO};
        setup.queueFamilyIndex=family;setup.flags=VK_COMMAND_POOL_CREATE_TRANSIENT_BIT;
        succeeded(vkCreateCommandPool(device,&setup,nullptr,&b.commands),"Create command pool");
        VkCommandBufferAllocateInfo create{VK_STRUCTURE_TYPE_COMMAND_BUFFER_ALLOCATE_INFO};
        create.commandPool=b.commands;create.level=VK_COMMAND_BUFFER_LEVEL_PRIMARY;create.commandBufferCount=1;
        VkCommandBuffer cmd{};
        succeeded(vkAllocateCommandBuffers(device,&create,&cmd),"Allocate compute command buffer");
        VkCommandBufferBeginInfo begin{VK_STRUCTURE_TYPE_COMMAND_BUFFER_BEGIN_INFO};
        begin.flags=VK_COMMAND_BUFFER_USAGE_ONE_TIME_SUBMIT_BIT;
        succeeded(vkBeginCommandBuffer(cmd,&begin),"Begin dispatch");
        std::array<VkWriteDescriptorSet,MaxSlots> writes{};
        for(uint32_t i=0;i<d.info.count;i++){
            auto& r=b.items[i];auto& s=d.slots[i];
            createResource(r,s,d.data[i]);
            auto& w=writes[i];
            w.sType=VK_STRUCTURE_TYPE_WRITE_DESCRIPTOR_SET;
            w.dstSet=set;w.dstBinding=s.binding;w.descriptorCount=1;w.descriptorType=type(s.kind);
            if(s.texture()||s.kind==Sampler)w.pImageInfo=&r.binding;
            else w.pBufferInfo=&r.memory;
            if(s.texture()){
                transition(cmd,r,VK_IMAGE_LAYOUT_UNDEFINED,VK_IMAGE_LAYOUT_TRANSFER_DST_OPTIMAL,
                    VK_PIPELINE_STAGE_TOP_OF_PIPE_BIT,VK_PIPELINE_STAGE_TRANSFER_BIT,0,VK_ACCESS_TRANSFER_WRITE_BIT);
                vkCmdCopyBufferToImage(cmd,r.buffer,r.image,VK_IMAGE_LAYOUT_TRANSFER_DST_OPTIMAL,1,&r.region);
                transition(cmd,r,VK_IMAGE_LAYOUT_TRANSFER_DST_OPTIMAL,VK_IMAGE_LAYOUT_GENERAL,
                    VK_PIPELINE_STAGE_TRANSFER_BIT,VK_PIPELINE_STAGE_COMPUTE_SHADER_BIT,VK_ACCESS_TRANSFER_WRITE_BIT,
                    VK_ACCESS_SHADER_READ_BIT|VK_ACCESS_SHADER_WRITE_BIT);
            }
        }
        vkUpdateDescriptorSets(device,d.info.count,writes.data(),0,nullptr);
        vkCmdBindPipeline(cmd,VK_PIPELINE_BIND_POINT_COMPUTE,p.pipe);
        vkCmdBindDescriptorSets(cmd,VK_PIPELINE_BIND_POINT_COMPUTE,p.layout,0,1,&set,0,nullptr);
        vkCmdDispatch(cmd,g[0],g[1],g[2]);
        for(uint32_t i=0;i<d.info.count;i++)if(d.slots[i].kind==Image){
            auto& r=b.items[i];
            transition(cmd,r,VK_IMAGE_LAYOUT_GENERAL,VK_IMAGE_LAYOUT_TRANSFER_SRC_OPTIMAL,
                VK_PIPELINE_STAGE_COMPUTE_SHADER_BIT,VK_PIPELINE_STAGE_TRANSFER_BIT,
                VK_ACCESS_SHADER_WRITE_BIT,VK_ACCESS_TRANSFER_READ_BIT);
            vkCmdCopyImageToBuffer(cmd,r.image,VK_IMAGE_LAYOUT_TRANSFER_SRC_OPTIMAL,r.buffer,1,&r.region);
        }
        VkMemoryBarrier finish{VK_STRUCTURE_TYPE_MEMORY_BARRIER};
        finish.srcAccessMask=VK_ACCESS_TRANSFER_WRITE_BIT|VK_ACCESS_SHADER_WRITE_BIT;
        finish.dstAccessMask=VK_ACCESS_HOST_READ_BIT;
        vkCmdPipelineBarrier(cmd,VK_PIPELINE_STAGE_TRANSFER_BIT|VK_PIPELINE_STAGE_COMPUTE_SHADER_BIT,
            VK_PIPELINE_STAGE_HOST_BIT,0,1,&finish,0,nullptr,0,nullptr);
        succeeded(vkEndCommandBuffer(cmd),"Record compute commands");
        VkFenceCreateInfo fence{VK_STRUCTURE_TYPE_FENCE_CREATE_INFO};
        succeeded(vkCreateFence(device,&fence,nullptr,&b.fence),"Create compute fence");
        VkSubmitInfo submit{VK_STRUCTURE_TYPE_SUBMIT_INFO};
        submit.commandBufferCount=1;submit.pCommandBuffers=&cmd;
        succeeded(vkQueueSubmit(queue,1,&submit,b.fence),"Submit compute commands");
        succeeded(vkWaitForFences(device,1,&b.fence,VK_TRUE,UINT64_MAX),"Wait for compute completion");
        for(uint32_t i=0;i<d.info.count;i++)if(d.slots[i].writable())
            std::memcpy(d.data[i].data(),b.items[i].mapped,d.data[i].size());
    }
};
}
std::unique_ptr<Device> open(){
    auto device=std::make_unique<Vulkan>();
    device->initialize();
    return device;
}
}
