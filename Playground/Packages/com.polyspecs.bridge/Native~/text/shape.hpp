#pragma once
#include <algorithm>
#include <cmath>
#include <cstdint>
#include <cstring>
#include <span>
#include <vector>
#include <SheenBidi/SheenBidi.h>
#include <hb.h>
#include <hb-ot.h>

namespace ps::text {
// The same immutable face bytes back FreeType and HarfBuzz. Keep one
// shaping font per face. Its parent supplies OpenType metrics for glyphs
// absent from the Unity atlas, including ligatures produced by GSUB.
class Shaper {
    using Word=std::int32_t;
    using Input=std::span<const std::uint8_t>;
    using Bytes=std::span<std::uint8_t>;
    static constexpr int badSize=23,badBuffer=101,badFace=35;
    static constexpr std::size_t prefix=32,record=6*sizeof(Word);
    static Word get(Input a,std::size_t i){
        Word n;std::memcpy(&n,a.data()+i*sizeof(n),sizeof(n));return n;
    }
    static void put(Bytes a,std::size_t i,Word n){std::memcpy(a.data()+i*sizeof(n),&n,sizeof(n));}
    hb_font_t* font=nullptr;
    hb_buffer_t* buffer=nullptr;
    std::vector<std::uint16_t> text;
    std::vector<Word> advances;
    int sample=0;
    int scale=0;
    static hb_position_t advance(hb_font_t* f,void* data,hb_codepoint_t id,void*){
        const auto& s=*static_cast<const Shaper*>(data);
        if(id>=s.advances.size()||s.advances[id]==INT32_MIN)
            return hb_font_get_glyph_h_advance(hb_font_get_parent(f),id);
        const double v=static_cast<double>(s.advances[id])*s.scale/s.sample;
        return static_cast<Word>(std::round(std::clamp(v,-16777216.,16777216.)));
    }
public:
    Shaper()=default;
    Shaper(const Shaper&)=delete;
    Shaper& operator=(const Shaper&)=delete;
    ~Shaper(){clear();}
    void clear(){
        if(buffer)hb_buffer_destroy(buffer);
        if(font)hb_font_destroy(font);
        buffer=nullptr;font=nullptr;
        std::vector<Word>().swap(advances);
        std::vector<std::uint16_t>().swap(text);
    }
    bool open(Input file,unsigned index){
        if(font)return true;
        hb_blob_t* blob=hb_blob_create(reinterpret_cast<const char*>(file.data()),
            static_cast<unsigned>(file.size()),HB_MEMORY_MODE_READONLY,nullptr,nullptr);
        hb_face_t* face=hb_face_create(blob,index);
        hb_blob_destroy(blob);
        if(!hb_face_get_glyph_count(face)){hb_face_destroy(face);return false;}
        hb_font_t* base=hb_font_create(face);
        hb_face_destroy(face);
        hb_ot_font_set_funcs(base);
        font=hb_font_create_sub_font(base);
        hb_font_destroy(base);
        hb_font_funcs_t* funcs=hb_font_funcs_create();
        hb_font_funcs_set_glyph_h_advance_func(funcs,advance,nullptr,nullptr);
        hb_font_set_funcs(font,funcs,this,nullptr);
        hb_font_funcs_destroy(funcs);
        buffer=hb_buffer_create();
        if(hb_font_is_immutable(font)||!hb_buffer_allocation_successful(buffer)){clear();return false;}
        return true;
    }
    // Buffer 9 stores signed (glyph index, advance) pairs in 26.6 units
    // at the atlas sampling point size. Validate the whole table first.
    int configure(Input input){
        if(!font)return badFace;
        if(input.size()<prefix)return badBuffer;
        const int count=get(input,1),size=get(input,2);
        if(count<0||count>65536||size<=0||size>16384*64||
            input.size()!=prefix+static_cast<std::size_t>(count)*8)return badBuffer;
        int high=-1;
        for(int i=0;i<count;i++){
            const int id=get(input,8+2*i),w=get(input,9+2*i);
            if(id<0||id>=65536||w<-(1<<24)||w>(1<<24))return badBuffer;
            high=std::max(high,id);
        }
        advances.assign(high+1,INT32_MIN);
        for(int i=0;i<count;i++)advances[get(input,8+2*i)]=get(input,9+2*i);
        sample=size;
        hb_font_changed(font);
        return 0;
    }
    // The embedding levels and script runs apply to code units, before
    // shaping or wrapping. Resolve each paragraph with its own base level.
    int paragraph(Input input,Bytes output){
        if(input.size()<prefix||output.size()<prefix)return badBuffer;
        const int n=get(input,1),dir=get(input,2);
        if(n<0||n>262144||input.size()!=prefix+static_cast<std::size_t>(n)*2||
            output.size()<input.size()||dir<0||dir>1)return badBuffer;
        put(output,0,n);
        if(!n)return 0;
        text.resize(n);std::memcpy(text.data(),input.data()+prefix,n*2);
        SBCodepointSequence sequence{SBStringEncodingUTF16,text.data(),static_cast<SBUInteger>(n)};
        auto algorithm=SBAlgorithmCreate(&sequence);
        if(!algorithm)return badBuffer;
        auto data=output.data()+prefix;
        SBUInteger offset=0;
        const auto total=static_cast<SBUInteger>(n);
        while(offset<total){
            auto p=SBAlgorithmCreateParagraph(algorithm,offset,total-offset,static_cast<SBLevel>(dir));
            if(!p)break;
            const auto consumed=SBParagraphGetLength(p);
            if(!consumed||consumed>total-offset){SBParagraphRelease(p);break;}
            std::memcpy(data+offset,SBParagraphGetLevelsPtr(p),consumed);
            offset+=consumed;
            SBParagraphRelease(p);
        }
        SBAlgorithmRelease(algorithm);
        if(offset!=total)return badBuffer;
        auto scan=SBScriptLocatorCreate();
        if(!scan)return badBuffer;
        SBScriptLocatorLoadCodepoints(scan,&sequence);
        std::memset(data+n,0,n);
        while(SBScriptLocatorMoveNext(scan)){
            const auto* a=SBScriptLocatorGetAgent(scan);
            if(a->offset>total||a->length>total-a->offset){
                SBScriptLocatorRelease(scan);return badBuffer;
            }
            std::memset(data+n+a->offset,a->script,a->length);
        }
        SBScriptLocatorRelease(scan);
        return 0;
    }
    int shape(Input input,Bytes output){
        if(!font)return badFace;
        if(input.size()<prefix||output.size()<prefix)return badBuffer;
        const int n=get(input,1),size=get(input,2),flags=get(input,3);
        if(n<0||n>262144||input.size()!=prefix+static_cast<std::size_t>(n)*2)return badBuffer;
        if(size<1||size>16384*64||(flags&~15))return badSize;
        if(!n){put(output,0,0);return 0;}
        text.resize(n);std::memcpy(text.data(),input.data()+prefix,n*2);
        scale=size;
        hb_font_set_scale(hb_font_get_parent(font),size,size);
        hb_font_set_scale(font,size,size);
        hb_buffer_reset(buffer);
        hb_buffer_set_direction(buffer,flags&1?HB_DIRECTION_RTL:HB_DIRECTION_LTR);
        hb_buffer_set_language(buffer,hb_language_from_string("und",3));
        hb_buffer_set_cluster_level(buffer,HB_BUFFER_CLUSTER_LEVEL_MONOTONE_GRAPHEMES);
        hb_buffer_add_utf16(buffer,text.data(),n,0,n);
        hb_buffer_guess_segment_properties(buffer);
        hb_feature_t features[5]{};
        unsigned count=0;
        auto disable=[&](hb_tag_t tag){features[count++]={tag,0,0,HB_FEATURE_GLOBAL_END};};
        if(flags&6)disable(HB_TAG('k','e','r','n'));
        if(flags&10){
            disable(HB_TAG('l','i','g','a'));
            disable(HB_TAG('c','l','i','g'));
        }
        if(flags&2){
            disable(HB_TAG('c','a','l','t'));
            disable(HB_TAG('d','l','i','g'));
        }
        if(!hb_shape_full(font,buffer,features,count,nullptr)||!hb_buffer_allocation_successful(buffer))
            return badFace;
        unsigned length=0;
        const auto* info=hb_buffer_get_glyph_infos(buffer,&length);
        const auto* pos=hb_buffer_get_glyph_positions(buffer,nullptr);
        if(length>524288)return badSize;
        put(output,0,length);
        if(output.size()<prefix+length*record)return badBuffer;
        for(unsigned i=0;i<length;i++){
            const std::size_t base=8+6*i;
            put(output,base,info[i].codepoint);put(output,base+1,info[i].cluster);
            put(output,base+2,pos[i].x_advance);put(output,base+3,pos[i].y_advance);
            put(output,base+4,pos[i].x_offset);put(output,base+5,pos[i].y_offset);
        }
        return 0;
    }
};
}
