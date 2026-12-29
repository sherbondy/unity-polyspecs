using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Text.RegularExpressions;
using Newtonsoft.Json.Linq;
using UnityEditor;
using UnityEngine;

namespace PolySpecs.Editor
{
    // A custom texture pass has one uniform vertex function. Dispatch one
    // invocation per destination pixel and compile the author's fragment
    // body for both compute backends. No shader source runs in Lens script.
    internal static partial class KernelCompiler
    {
        static readonly Regex TextureBlock=new Regex(@"\b(CG|HLSL)(PROGRAM|INCLUDE)\b([\s\S]*?)\bEND\1\b");
        static readonly Regex TextureFragment=new Regex(@"^[ \t]*#[ \t]*pragma\s+fragment\s+(\w+)",RegexOptions.Multiline);
        static readonly Regex TextureVertex=new Regex(@"^[ \t]*#[ \t]*pragma\s+vertex\s+(\w+)",RegexOptions.Multiline);
        static readonly Regex Comments=new Regex(@"//[^\r\n]*|/\*[\s\S]*?\*/");
        static readonly Regex TextureSampler=new Regex(@"\bsampler2D(?:_float|_half)?\s+([A-Za-z_]\w*)\s*;");
        static readonly Regex TextureKeywords=new Regex(@"(#[ \t]*pragma\s+(?:shader_feature|multi_compile)(?:_local)?)_fragment\b");
        static readonly Regex LinePragmas=new Regex(@"^[ \t]*#[ \t]*pragma\b[^\r\n]*",RegexOptions.Multiline);
        const string TextureHead=@"// Surface coordinates are pixel centers, measured from the bottom left.
struct v2f_customrendertexture {
    float4 vertex;
    float3 localTexcoord;
    float3 globalTexcoord;
    uint primitiveID;
    float3 direction;
};
struct v2f_init_customrendertexture {
    float4 vertex;
    float3 texcoord;
    float3 direction;
};
float4 _CustomRenderTextureInfo;
float4 _CustomRenderTextureParameters;
float4 _Time, _SinTime, _CosTime, unity_DeltaTime;
float4 _PolyRegion, _PolyRotation;
float4 _SelfTexture2D_TexelSize;
Texture2D<float4> _SelfTexture2D;
SamplerState sampler_SelfTexture2D;
RWTexture2D<float4> _PolyTarget;
#define _CustomRenderTextureWidth _CustomRenderTextureInfo.x
#define _CustomRenderTextureHeight _CustomRenderTextureInfo.y
#define _CustomRenderTextureDepth _CustomRenderTextureInfo.z
#define _CustomRenderTextureCubeFace _CustomRenderTextureInfo.w
#define _CustomRenderTexture3DSlice _CustomRenderTextureInfo.w
#define tex2D(t,uv) t.SampleLevel(sampler##t, (uv).xy, 0.0)
#define tex2Dlod(t,uv) t.SampleLevel(sampler##t, (uv).xy, (uv).w)
#define fixed float
#define fixed2 float2
#define fixed3 float3
#define fixed4 float4
#define UNITY_UV_STARTS_AT_TOP 1
";
        const string TextureTail=@"
[numthreads(8,8,1)]
void PolyUpdate(uint3 pixel : SV_DispatchThreadID) {
    const float2 dimensions=_CustomRenderTextureInfo.xy;
    if(any(pixel.xy>=uint2(dimensions)))return;
    float2 xy=float2(pixel.xy)+0.5;
    float2 delta=xy-_PolyRegion.xy;
    if(_PolyRotation.w>0.5)delta-=dimensions*floor(delta/dimensions+0.5);
    float2 offset=float2(dot(delta,_PolyRotation.xy),dot(delta,float2(-_PolyRotation.y,_PolyRotation.x)));
    float2 local=offset/_PolyRegion.zw+0.5;
    if(any(local<0)||any(local>=1))return;
    v2f_customrendertexture polySurface;
    polySurface.vertex=float4(xy.x,dimensions.y-xy.y,0,1);
    polySurface.primitiveID=(uint)_PolyRotation.z;
    polySurface.localTexcoord=float3(local,0.5);
    polySurface.globalTexcoord=float3(xy/dimensions,0.5);
    polySurface.direction=float3(0,0,1);
    v2f_init_customrendertexture polyInit;
    polyInit.vertex=polySurface.vertex;
    polyInit.texcoord=polySurface.globalTexcoord;
    polyInit.direction=polySurface.direction;
    _PolyTarget[pixel.xy]=POLY_COLOR;
}
";

        // Only ShaderLab commands participate in pass state. Remove entire
        // programs and quoted strings before looking for keywords. In
        // particular, "blend" is a perfectly ordinary HLSL variable name.
        static readonly Regex StateTokens=new Regex(@"""(?:\\.|[^""\\])*""|\[[^\]]*\]|[A-Za-z_]\w*|\d+|[{},]");
        static readonly Regex StateProperty=new Regex(@"^\[\s*([A-Za-z_]\w*)\s*\]$");
        internal static JArray[] TextureStates(string source,bool raster=false)
        {
            var outer=TextureBlock.Replace(Comments.Replace(source,""),block=>
                block.Groups[2].Value=="PROGRAM"?" __POLY_PROGRAM__ ":" ");
            var tokens=StateTokens.Matches(outer).Cast<Match>().Select(m=>m.Value).ToArray();
            var result=new List<JArray>();
            int pos=0;
            bool Is(string text)=>pos<tokens.Length&&tokens[pos].Equals(text,StringComparison.OrdinalIgnoreCase);
            bool Take(string text){if(!Is(text))return false;pos++;return true;}
            string Next()=>pos<tokens.Length?tokens[pos++]:throw new NotSupportedException("Incomplete ShaderLab command.");
            NotSupportedException Invalid(string token)=>new NotSupportedException("Unsupported "+(raster?"procedural":"custom texture")+" pass state "+token+".");
            object Value(int kind)
            {
                var token=Next();
                var match=StateProperty.Match(token);
                if(match.Success)return match.Groups[1].Value;
                if(kind==0&&Enum.TryParse(token,true,out UnityEngine.Rendering.BlendMode factor)&&
                    (int)factor>=0&&(int)factor<=10)return (int)factor;
                if(kind==1){
                    if(token.Equals("Sub",StringComparison.OrdinalIgnoreCase))return 1;
                    if(token.Equals("RevSub",StringComparison.OrdinalIgnoreCase))return 2;
                    if(Enum.TryParse(token,true,out UnityEngine.Rendering.BlendOp op)&&(int)op>=0&&(int)op<=4)return (int)op;
                }
                if(kind==3&&Enum.TryParse(token,true,out UnityEngine.Rendering.CullMode culling)&&
                    (int)culling>=0&&(int)culling<=2)return (int)culling;
                if(kind==4){
                    // ShaderLab abbreviates these two names. Numeric render states
                    // and material references use Unity's CompareFunction values.
                    if(token.Equals("LEqual",StringComparison.OrdinalIgnoreCase))return (int)UnityEngine.Rendering.CompareFunction.LessEqual;
                    if(token.Equals("GEqual",StringComparison.OrdinalIgnoreCase))return (int)UnityEngine.Rendering.CompareFunction.GreaterEqual;
                    if(Enum.TryParse(token,true,out UnityEngine.Rendering.CompareFunction depth)&&
                        (int)depth>=0&&(int)depth<=8)return (int)depth;
                }
                if(kind==5){
                    if(string.Equals(token,"On",StringComparison.OrdinalIgnoreCase))return 1;
                    if(string.Equals(token,"Off",StringComparison.OrdinalIgnoreCase))return 0;
                }
                if(kind==2){
                    if(token=="0")return 0;
                    int mask=0;
                    foreach(char c in token.ToUpperInvariant()){
                        int channel="ABGR".IndexOf(c);
                        if(channel<0)throw Invalid(token);
                        mask|=1<<channel;
                    }
                    return mask;
                }
                throw Invalid(token);
            }
            void Target()
            {
                if(pos<tokens.Length&&char.IsDigit(tokens[pos][0])&&!Take("0"))
                    throw new NotSupportedException("Custom Render Textures have one color target.");
            }
            void Skip()
            {
                int depth=1;
                while(depth>0){
                    string t=Next();
                    if(t=="{")depth++;
                    else if(t=="}")depth--;
                }
            }
            void Read(object[] state,int depth)
            {
                if(depth>16)throw new NotSupportedException("ShaderLab nesting exceeds the texture pass limit.");
                var children=new List<int>();
                bool program=false;
                while(pos<tokens.Length){
                    if(Take("}"))break;
                    if(Take("__POLY_PROGRAM__")){program=true;continue;}
                    if(Take("Category")||Take("SubShader")||Take("Pass")){
                        if(!Take("{"))throw Invalid("block");
                        children.Add(pos);
                        Skip();
                        continue;
                    }
                    if(Take("{")){Skip();continue;}
                    if(Is("GrabPass")||Is("UsePass")||Is("Stencil"))throw Invalid(Next());
                    if(Take("Blend")){
                        Target();
                        if(Take("Off")){
                            state[0]=state[2]=1;state[1]=state[3]=0;
                            state[4]=state[5]=0;
                            continue;
                        }
                        state[0]=state[2]=Value(0);state[1]=state[3]=Value(0);
                        if(Take(",")){state[2]=Value(0);state[3]=Value(0);}
                    }else if(Take("BlendOp")){
                        Target();
                        state[4]=state[5]=Value(1);
                        if(Take(","))state[5]=Value(1);
                    }else if(raster&&Take("Cull")){
                        state[7]=Value(3);
                    }else if(raster&&Take("ZTest")){
                        state[8]=Value(4);
                    }else if(raster&&Take("ZWrite")){
                        state[9]=Value(5);
                    }else if(raster&&(Is("Offset")||Is("AlphaToMask")||Is("ZClip")||Is("Conservative")))throw Invalid(Next());
                    else if(Take("ColorMask")){
                        state[6]=Value(2);
                        Target();
                    }else pos++;
                }
                // SubShader defaults apply even when the declaration follows
                // the Pass. Siblings inherit independent copies.
                if(program)result.Add(new JArray(state));
                int end=pos;
                foreach(var child in children){pos=child;Read((object[])state.Clone(),depth+1);}
                pos=end;
            }
            while(pos<tokens.Length&&!Take("{"))pos++;
            Read(raster?new object[]{1,0,1,0,0,0,15,2,4,1}:new object[]{1,0,1,0,0,0,15},0);
            return result.ToArray();
        }

        const string TextureBlend=@"
float4 _PolyFactors, _PolyWrites;
float4 polyFactor(int factor, float4 src, float4 dst) {
    if(factor==0)return 0;
    if(factor==1)return 1;
    if(factor==2)return dst;
    if(factor==3)return src;
    if(factor==4)return 1-dst;
    if(factor==5)return src.aaaa;
    if(factor==6)return 1-src;
    if(factor==7)return dst.aaaa;
    if(factor==8)return 1-dst.aaaa;
    if(factor==9){
        float f=min(src.a,1-dst.a);
        return float4(f,f,f,1);
    }
    return 1-src.aaaa;
}
float4 polyCombine(int op, float4 src, float4 dst, int from, int to) {
    if(op==3)return min(src,dst);
    if(op==4)return max(src,dst);
    float4 a=src*polyFactor(from,src,dst);
    float4 b=dst*polyFactor(to,src,dst);
    if(op==1)return a-b;
    if(op==2)return b-a;
    return a+b;
}
float4 polyComposite(float4 src, float4 dst) {
    float4 result=polyCombine(POLY_OP,src,dst,POLY_FROM,POLY_TO);
    result.a=polyCombine(POLY_AOP,src,dst,POLY_AFROM,POLY_ATO).a;
    int mask=POLY_WRITES;
    return float4((mask&8)?result.r:dst.r,(mask&4)?result.g:dst.g,
                  (mask&2)?result.b:dst.b,(mask&1)?result.a:dst.a);
}
";

        static string BlendCode(JArray state)
        {
            // Constant-fold fixed state. Only bracketed material properties
            // need uniforms. The common overwrite path never reads the target.
            if(JToken.DeepEquals(state,new JArray(1,0,1,0,0,0,15)))return "";
            string Param(int index,string uniform)=>state[index].Type==JTokenType.String?
                "(int)"+uniform:state[index].ToString();
            return TextureBlend.Replace("POLY_FROM",Param(0,"_PolyFactors.x"))
                .Replace("POLY_TO",Param(1,"_PolyFactors.y"))
                .Replace("POLY_AFROM",Param(2,"_PolyFactors.z"))
                .Replace("POLY_ATO",Param(3,"_PolyFactors.w"))
                .Replace("POLY_OP",Param(4,"_PolyWrites.x"))
                .Replace("POLY_AOP",Param(5,"_PolyWrites.y"))
                .Replace("POLY_WRITES",Param(6,"_PolyWrites.z"));
        }

        internal static string TextureCode(string shared,string body,JArray state)
        {
            var fragment=TextureFragment.Match(body);
            var vertex=TextureVertex.Match(body);
            string v=vertex.Groups[1].Value;
            if(!fragment.Success||v is not ("CustomRenderTextureVertexShader" or "InitCustomRenderTextureVertexShader"))
                throw new NotSupportedException("Use a standard Custom Render Texture vertex function and a fragment entry point per pass.");
            var code=LinePragmas.Replace(shared+"\n"+body,"");
            code=TextureSampler.Replace(code,"Texture2D<float4> $1; SamplerState sampler$1;");
            code=Regex.Replace(code,@"\buniform\s+(?=Texture2D<float4>)","");
            string argument=v=="CustomRenderTextureVertexShader"?"polySurface":"polyInit";
            string result=fragment.Groups[1].Value+"("+argument+")";
            string blend=BlendCode(state);
            if(blend.Length!=0)result="polyComposite("+result+",_PolyTarget[pixel.xy])";
            return TextureHead+"\n"+code+blend+TextureTail.Replace("POLY_COLOR",result);
        }

        internal static JObject TextureProgram(Shader shader,int passes)
        {
            string asset=AssetDatabase.GetAssetPath(shader);
            var path=LocalPath(asset)??throw new NotSupportedException("The shader source must belong to the project or a package.");
            string root=UnityEditor.PackageManager.PackageInfo.FindForAssetPath(asset)?.resolvedPath??Application.dataPath;
            int budget=8*1024*1024;
            string source=Expand(path,root,new HashSet<string>(StringComparer.Ordinal),ref budget,true);
            source=TextureKeywords.Replace(Comments.Replace(source,""),"$1");
            var states=TextureStates(source);
            var blocks=TextureBlock.Matches(source).Cast<Match>().ToArray();
            string shared=string.Join("\n",blocks.Where(b=>b.Groups[2].Value=="INCLUDE").Select(b=>b.Groups[3].Value));
            string[] entries=blocks.Where(b=>b.Groups[2].Value=="PROGRAM").Select(b=>b.Groups[3].Value).ToArray();
            if(entries.Length==0||entries.Length!=passes||states.Length!=passes)
                throw new NotSupportedException("Expected one program per active custom texture pass.");
            var kernels=new JObject();
            var compiler=CompilerKey();
            var temp=Path.Combine(Path.GetTempPath(),"polytexture-"+Guid.NewGuid().ToString("N"));
            Directory.CreateDirectory(temp);
            try{
                for(int index=0;index<entries.Length;index++){
                    var choices=new JObject();
                    var state=states[index];
                    string kernel=TextureCode(shared,entries[index],state);
                    var variants=Permutations(shared+"\n"+entries[index],out var keywords);
                    foreach(var keys in variants){
                        string code=PlatformDefines()+Defines(keys)+kernel;
                        choices[KeywordKey(keys)]=CompileTargets(code,"PolyUpdate",temp,compiler);
                    }
                    kernels[index.ToString()]=new JObject{{"name","Pass"+index},{"threads",new JArray(8,8,1)},
                        {"keywords",new JArray(keywords)},{"variants",choices}};
                    if(state.Any(value=>value.Type==JTokenType.String))kernels[index.ToString()]["blend"]=state;
                }
            }finally{
                if(Directory.Exists(temp))Directory.Delete(temp,true);
            }
            return new JObject{{"name",shader.name},{"kernels",kernels},{"keywords",new JArray()},
                {"keywordInfo",AssetCompiler.ShaderKeywords(shader.keywordSpace)},{"enabled",new JArray()}};
        }
    }
}
