#include "face.hpp"
#include "shape.hpp"
#include <algorithm>
#include <cstring>
#include <vector>
#include <ft2build.h>
#include FT_FREETYPE_H
#include FT_MODULE_H

namespace ps::text {
namespace {
using Bytes=std::span<std::uint8_t>;
using Input=std::span<const std::uint8_t>;
using Word=std::int32_t;
constexpr std::size_t prefix=32;
constexpr std::size_t bitmap=64;
constexpr int badFace=35,badSize=23,badGlyph=16,badBuffer=101;
Word get(Input b,int i){
    Word v;std::memcpy(&v,b.data()+i*sizeof(Word),sizeof(Word));return v;
}
void put(Bytes b,int i,Word n){std::memcpy(b.data()+i*sizeof(Word),&n,sizeof(Word));}
void name(Bytes b,int offset,const char* text){
    auto dst=b.subspan(offset,128);
    std::fill(dst.begin(),dst.end(),0);
    if(text)std::memcpy(dst.data(),text,std::min(std::strlen(text),dst.size()-1));
}
}
class Face::State {
    FT_Library lib=nullptr;
    FT_Face face=nullptr;
    std::vector<std::uint8_t> file;
    std::vector<FT_Face> siblings;
    Shaper shaper;
    void clear(){
        shaper.clear();
        for(auto other:siblings)if(other)FT_Done_Face(other);
        siblings.clear();
        if(face){FT_Done_Face(face);face=nullptr;}
        file.clear();
    }
    // Each face in a collection can have its own Unicode character map.
    // Probe in file order. Reuse the loaded bytes and leave the selected
    // face, its metrics and the shaping context untouched.
    int firstFace(int code,int count,Bytes out){
        if(!face)return badFace;
        if(out.size()<sizeof(Word))return badBuffer;
        if(code<0||code>0x10ffff||count<1||count>face->num_faces)return 4;
        put(out,0,-1);
        for(int i=0;i<count;++i){
            FT_Face test=face;
            if(i!=face->face_index){
                if(static_cast<std::size_t>(i)>=siblings.size()){
                    siblings.resize(i+1,nullptr);
                    FT_Face other=nullptr;
                    if(!FT_New_Memory_Face(lib,file.data(),static_cast<FT_Long>(file.size()),i,&other))
                        siblings[i]=other;
                }
                test=siblings[i];
            }
            if(test&&FT_Get_Char_Index(test,code)){put(out,0,i);break;}
        }
        return 0;
    }
    int resize(int size,Bytes out){
        if(!face)return badFace;
        // Point size zero for SetFaceSize uses FT's minimum raster size
        // with zero scaled metrics. A zero at load uses the face's em.
        // The independent bitmap dimension and storage limits still apply.
        if(size<0||size>16384*64)return badSize;
        if(out.size()<320)return badBuffer;
        if(auto e=FT_Set_Char_Size(face,0,size,72,72))return e;
        put(out,0,face->units_per_EM);put(out,1,face->ascender);put(out,2,face->descender);
        put(out,3,face->height);put(out,4,face->underline_position);put(out,5,face->underline_thickness);
        put(out,6,face->num_faces);put(out,7,face->face_index);put(out,8,face->num_glyphs);
        put(out,9,size);put(out,10,FT_HAS_COLOR(face)?1:0);
        name(out,64,face->family_name);name(out,192,face->style_name);
        return 0;
    }
    int glyph(int index,int flags,int render,int padding,Bytes out){
        if(!face)return badFace;
        if(index<0||index>=face->num_glyphs)return badGlyph;
        if(out.size()<bitmap)return badBuffer;
        // Only public GlyphLoadFlags. Do not accept driver-specific flags or
        // internal transformation flags from the caller.
        // Unity honors NO_HINTING and NO_AUTOHINT but does not ask
        // the auto-hinter to override a font's own hinting instructions.
        flags&=0x70900f;
        if(render){
            // Keep glyph coverage and bearings in the same grid as the
            // texture allocator. Explicit load-only callers keep their flags.
            flags=(render&8)?FT_LOAD_NO_AUTOHINT:FT_LOAD_NO_HINTING;
            if(render&65536)flags|=FT_LOAD_COLOR;
        }
        if(auto e=FT_Load_Glyph(face,index,flags))return e;
        auto slot=face->glyph;
        const auto m=slot->metrics;
        put(out,0,index);put(out,1,m.width);put(out,2,m.height);put(out,3,m.horiBearingX);
        put(out,4,m.horiBearingY);put(out,5,m.horiAdvance);
        if(!render)return 0;
        const bool sdf=(render&96)!=0;
        if(padding<0||padding>128||m.width>4096*64||m.height>4096*64||m.width<0||m.height<0)return badSize;
        if(sdf){
            unsigned spread=static_cast<unsigned>(std::clamp(padding+1,2,32));
            if(auto e=FT_Property_Set(lib,"sdf","spread",&spread))return e;
            if(auto e=FT_Property_Set(lib,"bsdf","spread",&spread))return e;
            if((render&64)&&slot->format!=FT_GLYPH_FORMAT_BITMAP){
                if(auto e=FT_Render_Glyph(slot,FT_RENDER_MODE_NORMAL))return e;
            }
        }
        const auto mode=sdf?FT_RENDER_MODE_SDF:(render&2)?FT_RENDER_MODE_MONO:FT_RENDER_MODE_NORMAL;
        if(m.width&&m.height)
            if(auto e=FT_Render_Glyph(slot,mode))return e;
        const auto& b=slot->bitmap;
        const bool rgba=b.pixel_mode==FT_PIXEL_MODE_BGRA;
        const unsigned channels=rgba?4u:1u;
        if(b.width>4096||b.rows>4096||(b.width&&b.rows&&!b.buffer))return badSize;
        const auto bytes=static_cast<std::size_t>(b.width)*b.rows*channels;
        put(out,6,slot->bitmap_left);put(out,7,slot->bitmap_top);
        put(out,8,b.width);put(out,9,b.rows);put(out,10,channels);
        if(bytes>out.size()-bitmap)return badBuffer;
        if(!bytes)return 0;
        if(!rgba&&b.pixel_mode!=FT_PIXEL_MODE_MONO&&b.pixel_mode!=FT_PIXEL_MODE_GRAY)return 2;
        auto dst=out.data()+bitmap;
        for(unsigned y=0;y<b.rows;y++){
            const auto src=b.buffer+static_cast<std::ptrdiff_t>(b.pitch)*y;
            if(rgba){
                for(unsigned x=0;x<4*b.width;x+=4){
                    // Color strikes are premultiplied BGRA. Unity samples
                    // straight color from an RGBA texture.
                    int a=src[x+3];
                    for(unsigned i=0;i<3;i++)*dst++=a?std::min(255,(src[x+2-i]*255+a/2)/a):0;
                    *dst++=a;
                }
            }else if(b.pixel_mode==FT_PIXEL_MODE_MONO){
                for(unsigned x=0;x<b.width;x++)*dst++=src[x/8]&(0x80>>(x%8))?255:0;
            }else{std::memcpy(dst,src,b.width);dst+=b.width;}
        }
        return 0;
    }
public:
    State(){if(FT_Init_FreeType(&lib)!=0)lib=nullptr;}
    ~State(){clear();if(lib)FT_Done_FreeType(lib);}
    int run(Input in,Bytes out){
        if(!lib)return 33;
        if(in.size()<prefix)return badBuffer;
        int a=get(in,1),b=get(in,2),c=get(in,3);
        switch(get(in,0)){
            case 1:{
                if(in.size()<=prefix||in.size()-prefix>25*1024*1024||a<0)return 4;
                clear();
                file.assign(in.begin()+prefix,in.end());
                if(auto e=FT_New_Memory_Face(lib,file.data(),static_cast<FT_Long>(file.size()),a,&face)){
                    face=nullptr;file.clear();return e;
                }
                int error=resize(b==0?static_cast<int>(face->units_per_EM)*64:b,out);
                if(error)clear();
                return error;
            }
            case 2:clear();std::vector<std::uint8_t>().swap(file);return 0;
            case 3:
                if(!face||a<0||a>0x10ffff||b<0||b>0x10ffff)return 0;
                return b?FT_Face_GetCharVariantIndex(face,a,b):FT_Get_Char_Index(face,a);
            case 4:return glyph(a,b,0,0,out);
            case 5:return glyph(a,0,b,c,out);
            case 6:return resize(a,out);
            case 7:{
                if(!face)return badFace;
                if(out.size()<8)return badBuffer;
                FT_Vector v{};
                if(auto e=FT_Get_Kerning(face,a,b,FT_KERNING_UNFITTED,&v))return e;
                put(out,0,v.x);put(out,1,v.y);return 0;
            }
            case 10:return shaper.paragraph(in,out);
            case 11:return firstFace(a,b,out);
            case 8:case 9:
                if(!face||!shaper.open(file,static_cast<unsigned>(face->face_index)))return badFace;
                return get(in,0)==8?shaper.shape(in,out):shaper.configure(in);
            default:return 4;
        }
    }
};
Face::Face():state(std::make_unique<State>()){}
Face::~Face()=default;
int Face::execute(Input input,Bytes output){return state->run(input,output);}
}
