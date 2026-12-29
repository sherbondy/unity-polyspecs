using System;
using System.Collections.Generic;
using System.Linq;
using System.Text;
using System.Text.RegularExpressions;

namespace PolySpecs.Editor
{
    // Lower an ID-driven vertex pass to a compute stream. The Lens rasterizer
    // interpolates RGBA and the sampling coordinate, clips and filters the
    // texture, and applies the pass's depth, culling and blending states. Only
    // move fragment math to vertices when it commutes with interpolation.
    internal static class VertexExpansion
    {
        const string Head = @"
#define UNITY_SETUP_INSTANCE_ID(v) unity_InstanceID = (v).instanceID
#define UNITY_INITIALIZE_OUTPUT(type,name) name = (type)0
static uint unity_InstanceID;
#define fixed float
#define fixed2 float2
#define fixed3 float3
#define fixed4 float4
#define UNITY_MATRIX_M unity_ObjectToWorld
#define UNITY_MATRIX_I_M unity_WorldToObject
#define UNITY_MATRIX_MVP mul(UNITY_MATRIX_VP, unity_ObjectToWorld)
#define UNITY_MATRIX_MV mul(UNITY_MATRIX_V, unity_ObjectToWorld)
float4x4 unity_ObjectToWorld, unity_WorldToObject;
float4x4 UNITY_MATRIX_P, UNITY_MATRIX_V, UNITY_MATRIX_VP;
float4 _ScreenParams, _Time, _SinTime, _CosTime, unity_DeltaTime;
float3 _WorldSpaceCameraPos;
float4 UnityObjectToClipPos(float4 p) { return mul(UNITY_MATRIX_MVP, p); }
float4 UnityObjectToClipPos(float3 p) { return UnityObjectToClipPos(float4(p,1)); }
float3 UnityObjectToWorldDir(float3 d) { return normalize(mul((float3x3)unity_ObjectToWorld,d)); }
float4 UnityWorldToClipPos(float3 p) { return mul(UNITY_MATRIX_VP, float4(p,1)); }
float3 TransformObjectToWorld(float3 p) { return mul(unity_ObjectToWorld,float4(p,1)).xyz; }
float4 TransformObjectToHClip(float3 p) { return UnityObjectToClipPos(p); }
float4 TransformWorldToHClip(float3 p) { return UnityWorldToClipPos(p); }
#ifndef UNITY_UV_STARTS_AT_TOP
#define UNITY_UV_STARTS_AT_TOP 1
#endif
#ifndef UNITY_REVERSED_Z
#define UNITY_REVERSED_Z 1
#endif
#define UNITY_VERTEX_OUTPUT_STEREO
#define UNITY_INITIALIZE_VERTEX_OUTPUT_STEREO(o)
#define UNITY_SETUP_STEREO_EYE_INDEX_POST_VERTEX(o)
#define ZERO_INITIALIZE(type,x) x=(type)0
#define CBUFFER_START(name) cbuffer name {
#define CBUFFER_END };
#define TEXTURE2D(name) Texture2D name
#define SAMPLER(name) SamplerState name
#define SAMPLE_TEXTURE2D_LOD(t,s,uv,lod) t.SampleLevel(s,uv,lod)
#define UNITY_MATRIX_I_V unity_MatrixInvV
#define UNITY_MATRIX_I_P unity_MatrixInvP
#define UNITY_MATRIX_I_VP unity_MatrixInvVP
#define UNITY_MATRIX_IT_MV transpose(mul(unity_WorldToObject,unity_MatrixInvV))
float4x4 unity_MatrixInvV,unity_MatrixInvP,unity_MatrixInvVP;
float4 _ProjectionParams,_ZBufferParams,unity_OrthoParams;
float4 unity_WorldTransformParams;
float4x4 GetObjectToWorldMatrix(){return unity_ObjectToWorld;}
float4x4 GetWorldToObjectMatrix(){return unity_WorldToObject;}
float4x4 GetWorldToViewMatrix(){return UNITY_MATRIX_V;}
float4x4 GetViewToWorldMatrix(){return UNITY_MATRIX_I_V;}
float4x4 GetWorldToHClipMatrix(){return UNITY_MATRIX_VP;}
float4x4 GetViewToHClipMatrix(){return UNITY_MATRIX_P;}
float3 GetCameraPositionWS(){return _WorldSpaceCameraPos;}
float3 GetCurrentViewPosition(){return _WorldSpaceCameraPos;}
bool IsPerspectiveProjection(){return unity_OrthoParams.w==0;}
float3 GetViewForwardDir(){return -UNITY_MATRIX_V[2].xyz;}
float3 GetWorldSpaceViewDir(float3 p){return IsPerspectiveProjection()?_WorldSpaceCameraPos-p:-GetViewForwardDir();}
float3 GetWorldSpaceNormalizeViewDir(float3 p){return normalize(GetWorldSpaceViewDir(p));}
float GetOddNegativeScale(){return unity_WorldTransformParams.w;}
float3 TransformWorldToObject(float3 p){return mul(unity_WorldToObject,float4(p,1)).xyz;}
float3 TransformWorldToView(float3 p){return mul(UNITY_MATRIX_V,float4(p,1)).xyz;}
float3 TransformViewToWorld(float3 p){return mul(UNITY_MATRIX_I_V,float4(p,1)).xyz;}
float4 TransformWViewToHClip(float3 p){return mul(UNITY_MATRIX_P,float4(p,1));}
float3 TransformObjectToWorldDir(float3 d,bool norm=true){
    float3 v=mul((float3x3)unity_ObjectToWorld,d);
    return norm?normalize(v):v;
}
float3 TransformWorldToObjectDir(float3 d,bool norm=true){
    float3 v=mul((float3x3)unity_WorldToObject,d);
    return norm?normalize(v):v;
}
float3 TransformObjectToWorldNormal(float3 n,bool norm=true){
    float3 v=mul(n,(float3x3)unity_WorldToObject);
    return norm?normalize(v):v;
}
float3 UnityObjectToWorldNormal(float3 n){return TransformObjectToWorldNormal(n);}
float4 ComputeScreenPos(float4 p){
    return float4(0.5*(float2(p.x,p.y*_ProjectionParams.x)+p.ww),p.zw);
}
struct VertexPositionInputs {float3 positionWS; float3 positionVS; float4 positionCS; float4 positionNDC;};
VertexPositionInputs GetVertexPositionInputs(float3 p){
    VertexPositionInputs output;
    output.positionWS=TransformObjectToWorld(p);
    output.positionCS=TransformWorldToHClip(output.positionWS);
    output.positionVS=TransformWorldToView(output.positionWS);
    output.positionNDC=ComputeScreenPos(output.positionCS);
    return output;
}
#define TRANSFORM_TEX(tex,name) ((tex).xy * name##_ST.xy + name##_ST.zw)
struct PolyVertex { float4 clip; float4 tint; float4 uv; };
RWStructuredBuffer<PolyVertex> _PolyVertices;
StructuredBuffer<uint> _PolyIndices;
uint _PolyElements, _PolyVerticesTotal, _PolyIndexed, _PolyFirst, _PolyFirstInstance;
static float2 polyDrawUV;
float4 polyTexture(float2 uv) { polyDrawUV = uv; return 1.0; }
#define tex2D(t,u) polyTexture(u)
";
        const string Tail = @"
[numthreads(64,1,1)]
void PolyExpand(uint3 index:SV_DispatchThreadID)
{
    if(index.x >= _PolyVerticesTotal) return;
    uint vertex=index.x % _PolyElements;
    uint instance=index.x / _PolyElements;
    if(_PolyIndexed != 0) vertex=_PolyIndices[vertex];
#if defined(SHADER_API_VULKAN)
    else vertex+=_PolyFirst;
    instance+=_PolyFirstInstance;
#endif
    polyDrawUV=0;
    unity_InstanceID=instance;
    POLY_ARGUMENTS
    POLY_RESULT value=POLY_INVOKE;
    PolyVertex item;
    item.clip=value.POLY_POSITION;
    item.tint=POLY_PIXEL(value);
    item.uv=float4(polyDrawUV,0,0);
    _PolyVertices[index.x]=item;
}
";

        static NotSupportedException Invalid(string why)=>new NotSupportedException("Procedural shader: "+why+".");
        static readonly Regex Function=new Regex(@"\b(\w+)\s+([A-Za-z_]\w*)\s*\(([^{}();]*)\)\s*(?::\s*(\w+))?\s*{");
        static readonly Regex Structure=new Regex(@"\bstruct\s+([A-Za-z_]\w*)\s*{([^{}]*)}\s*;");
        static readonly Regex Member=new Regex(@"^\s*(?:in\s+)?([A-Za-z_]\w*)\s+([A-Za-z_]\w*)\s*(?::\s*([A-Za-z_]\w*))?\s*$");
        static readonly Regex NumberType=new Regex(@"^(?:float|half|fixed)[1-4]?$");
        static readonly Regex Number=new Regex(@"^(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?[hHfF]?$");
        static readonly Regex Lexeme=new Regex(@"\G\s*(\d+(?:\.\d*)?(?:[eE][+-]?\d+)?[hHfF]?|\.\d+(?:[eE][+-]?\d+)?[hHfF]?|[A-Za-z_]\w*|[-+*/.,;=()])");
        static Match One(Match[] matches,string label)
        {
            if(matches.Length!=1)throw Invalid("expected one "+label);
            return matches[0];
        }
        static Match Field(string term)
        {
            var field=Member.Match(term);
            if(!field.Success)throw Invalid("use a declaration with one variable per field");
            return field;
        }
        static string Arg(Match field,HashSet<string> streams)
        {
            string type=field.Groups[1].Value,semantic=field.Groups[3].Value.ToUpperInvariant();
            if(semantic.StartsWith("SV_",StringComparison.Ordinal)){
                if(type!="uint"&&type!="int")throw Invalid("vertex and instance IDs need integer inputs");
                switch(semantic){
                case "SV_VERTEXID":return "vertex";
                case "SV_INSTANCEID":return "instance";
                case "SV_DRAWID":return "0u";
                default:throw Invalid("unsupported input "+semantic);
                }
            }
            if(semantic=="POSITION0"||semantic=="NORMAL0"||semantic=="TANGENT0"||semantic=="COLOR0")
                semantic=semantic.Substring(0,semantic.Length-1);
            if(semantic=="TEXCOORD")semantic="TEXCOORD0";
            if(!NumberType.IsMatch(type)||!Regex.IsMatch(semantic,"^(?:POSITION|NORMAL|COLOR|TANGENT|TEXCOORD[0-7])$"))
                throw Invalid("expected a numeric mesh attribute or a vertex or instance ID");
            streams.Add(semantic);
            int size=type[type.Length-1]-'0';
            return "_PolyStream"+semantic+"[vertex]."+"xyzw".Substring(0,size>=1&&size<=4?size:1);
        }

        // Degrees in the interpolated attributes, plus one bit for a texture
        // sampled after interpolation. Uniform components may vary per draw.
        const int Varying=1, Texel=2;

        sealed class Fragment
        {
            readonly string arg;
            readonly HashSet<string> inputs=new HashSet<string>();
            readonly Dictionary<string,int> values=new Dictionary<string,int>();
            readonly string[] tokens;
            int at;
            int depth;
            string Texture;
            public Fragment(string body,string parameter,Match[] fields,string source)
            {
                arg=parameter;
                foreach(var field in fields){
                    string semantic=field.Groups[3].Value.ToUpperInvariant();
                    if(semantic!="SV_POSITION"&&!semantic.StartsWith("SV_",StringComparison.Ordinal)
                            &&NumberType.IsMatch(field.Groups[1].Value))
                        inputs.Add(field.Groups[2].Value);
                }
                var list=new List<string>();
                string text=body.Trim();
                if(text.Length>32768)throw Invalid("fragment too large");
                for(int pos=0;pos<text.Length;){
                    var found=Lexeme.Match(text,pos);
                    if(!found.Success)throw Invalid("fragment needs per-pixel evaluation");
                    list.Add(found.Groups[1].Value);
                    pos+=found.Length;
                }
                tokens=list.ToArray();
                // Only plain global data can be uniform. Undeclared names are
                // rejected even when a preprocessor definition exists.
                var globals=Regex.Replace(source,@"\{[^{}]*\}"," ");
                foreach(Match property in Regex.Matches(globals,@"(?:^|[;}\n])\s*(?:uniform\s+)?(?:float|half|fixed)[1-4]?\s+(\w+)\s*(?=;)"))
                    values[property.Groups[1].Value]=0;
            }

            string Peek=>at<tokens.Length?tokens[at]:"";
            string Next()=>at<tokens.Length?tokens[at++]:throw Invalid("incomplete fragment");
            bool Take(string token){if(Peek!=token)return false;at++;return true;}
            void Need(string token){if(!Take(token))throw Invalid("expected "+token+" in fragment");}
            static int Add(int a,int b)
            {
                if((a&Texel)!=(b&Texel))throw Invalid("cannot add an offset after texture sampling");
                return a|b;
            }
            static int Multiply(int a,int b)
            {
                if((a&b)!=0)throw Invalid("nonlinear fragment product");
                return a|b;
            }
            int Expression()
            {
                if(++depth>64)throw Invalid("fragment nesting exceeds 64");
                int x=Term();
                while(Take("+")||Take("-"))x=Add(x,Term());
                depth--;
                return x;
            }
            int Term()
            {
                int x=Operand();
                while(Peek=="*"||Peek=="/"){
                    bool divide=Next()=="/";
                    int y=Operand();
                    if(divide&&y!=0)throw Invalid("division by a varying");
                    x=Multiply(x,y);
                }
                return x;
            }
            int Operand()
            {
                while(Take("-")||Take("+")){}
                string key=Next();
                int value;
                if(key=="("){value=Expression();Need(")");}
                else if(Number.IsMatch(key))value=0;
                else if(key==arg){
                    Need(".");
                    if(!inputs.Contains(Next()))throw Invalid("fragment uses rasterizer-generated data");
                    value=Varying;
                }else if(Take("(")){
                    if(key=="tex2D"){
                        if(Texture!=null)throw Invalid("expected only one texture lookup");
                        Texture=Next();
                        if(!Regex.IsMatch(Texture,@"^[A-Za-z_]\w*$"))throw Invalid("use a material texture");
                        Need(",");Expression();Need(")");
                        value=Texel;
                    }else{
                        var terms=new List<int>{Expression()};
                        while(Take(","))terms.Add(Expression());
                        Need(")");
                        if(terms.Any(v=>(v&Texel)!=0))throw Invalid("texture channels cannot be remapped");
                        if(NumberType.IsMatch(key))value=terms.Aggregate(0,(a,b)=>a|b);
                        else if(key=="lerp"&&terms.Count==3)value=Multiply(Add(terms[0],terms[1]),terms[2]);
                        else if(key=="dot"&&terms.Count==2)value=Multiply(terms[0],terms[1]);
                        else throw Invalid("fragment function "+key+" needs per-pixel evaluation");
                    }
                }else if(!values.TryGetValue(key,out value))throw Invalid("unknown fragment value "+key);
                while(Take(".")){
                    if((value&Texel)!=0||!Regex.IsMatch(Next(),@"^(?:[xyzw]{1,4}|[rgba]{1,4})$"))
                        throw Invalid("unsupported fragment swizzle");
                }
                return value;
            }

            public string Validate()
            {
                while(at<tokens.Length){
                    if(Take("return")){
                        int degree=Expression();Need(";");
                        if(at!=tokens.Length||((degree&Texel)!=0)!=(Texture!=null))
                            throw Invalid("expected one unambiguous fragment result");
                        return Texture;
                    }
                    Take("const");
                    string type=Next(),name=Next();
                    if(!NumberType.IsMatch(type)||name==arg||values.ContainsKey(name))
                        throw Invalid("only straight-line, unmodified fragment locals are supported");
                    Need("=");
                    int x=Expression();Need(";");
                    if((x&Texel)!=0&&!type.EndsWith("4",StringComparison.Ordinal))
                        throw Invalid("texture samples must keep RGBA");
                    values.Add(name,x);
                }
                throw Invalid("no fragment return");
            }
        }
        // Preserve the texture and sampler binding. Lower only paired 2D
        // samples which the Lens material can evaluate after interpolation.
        // Leave explicit vertex SampleLevel calls on the compute device.
        static string SurfaceSamples(string code)
        {
            string Rewrite(string key,string sampler)
            {
                if(sampler!="sampler"+key)throw Invalid("fragment sampler must match "+key);
                string name=Regex.Escape(key);
                if(!Regex.IsMatch(code,@"\b(?:Texture2D\s+"+name+@"|TEXTURE2D\s*\(\s*"+name+@"\s*\))\s*;")||
                    !Regex.IsMatch(code,@"\b(?:SamplerState\s+sampler"+name+@"|SAMPLER\s*\(\s*sampler"+name+@"\s*\))\s*;"))
                    throw Invalid("declare a paired 2D sampler for "+key);
                return "tex2D("+key+",";
            }
            code=Regex.Replace(code,@"\bSAMPLE_TEXTURE2D\s*\(\s*(\w+)\s*,\s*(\w+)\s*,",
                m=>Rewrite(m.Groups[1].Value,m.Groups[2].Value));
            code=Regex.Replace(code,@"\b(\w+)\s*\.\s*Sample\s*\(\s*(\w+)\s*,",
                m=>Rewrite(m.Groups[1].Value,m.Groups[2].Value));
            return code;
        }


        public static string Build(string code,string vertex,string fragment,out string texture)
        {
            if(code.Length>1024*1024)throw Invalid("pass source exceeds 1 MiB");
            code=Regex.Replace(code,@"\bUNITY_VERTEX_INPUT_INSTANCE_ID\b","uint instanceID : SV_InstanceID;");
            code=Regex.Replace(code,@"\bUNITY_VERTEX_OUTPUT_STEREO\b","");
            code=Regex.Replace(code,@"\bUNITY_SETUP_STEREO_EYE_INDEX_POST_VERTEX\s*\(\s*\w+\s*\)\s*;?","");
            if(Regex.IsMatch(code,@"\bunity_StereoEyeIndex\b"))
                throw Invalid("stereo-dependent branches require eye-specific vertex data");
            code=SurfaceSamples(code);
            var streams=new HashSet<string>();
            var functions=Function.Matches(code).Cast<Match>().ToArray();
            Match Entry(string name)=>One(functions.Where(m=>m.Groups[2].Value==name).ToArray(),name+" function");
            Match[] Fields(string type){
                var data=One(Structure.Matches(code).Cast<Match>().Where(m=>m.Groups[1].Value==type).ToArray(),type+" declaration");
                return data.Groups[2].Value.Split(';').Where(t=>!string.IsNullOrWhiteSpace(t)).Select(Field).ToArray();
            }
            var input=Entry(vertex);
            var pixel=Entry(fragment);
            string result=input.Groups[1].Value;
            var layout=Fields(result);
            var position=One(layout.Where(f=>f.Groups[3].Value.Equals("SV_POSITION",StringComparison.OrdinalIgnoreCase)).ToArray(),"clip-space position");
            if(position.Groups[1].Value!="float4")throw Invalid("SV_POSITION must use float4");
            var declarations=new StringBuilder();
            var arguments=new List<string>();
            foreach(string item in input.Groups[3].Value.Split(',')){
                var field=Field(item);
                if(field.Groups[3].Success)arguments.Add(Arg(field,streams));
                else{
                    string type=field.Groups[1].Value,key="polyInput"+arguments.Count;
                    declarations.AppendLine(type+" "+key+";");
                    foreach(var arg in Fields(type))declarations.AppendLine(key+"."+arg.Groups[2].Value+"="+Arg(arg,streams)+";");
                    arguments.Add(key);
                }
            }
            var parameter=Field(pixel.Groups[3].Value);
            if(parameter.Groups[1].Value!=result||!Regex.IsMatch(pixel.Groups[1].Value,"^(?:half|float|fixed)4$")||
                !Regex.IsMatch(pixel.Groups[4].Value,@"^SV_TARGET0?$",RegexOptions.IgnoreCase))
                throw Invalid("expected one RGBA output from the vertex result");
            int start=pixel.Index+pixel.Length,end=code.IndexOf('}',start);
            if(end<0)throw Invalid("unterminated fragment");
            string body=code.Substring(start,end-start);
            texture=new Fragment(body,parameter.Groups[2].Value,layout,code).Validate();
            if(texture!=null&&!Regex.IsMatch(code,@"\b(?:(?:sampler2D|Texture2D)\s+"+Regex.Escape(texture)+
                @"|TEXTURE2D\s*\(\s*"+Regex.Escape(texture)+@"\s*\))\s*;"))
                throw Invalid("declare a 2D texture for "+texture);
            if(Regex.IsMatch(code,@"(?m)^\s*#\s*(define|undef)\s+(?:tex2D|SAMPLE_TEXTURE2D|TEXTURE2D|SAMPLER|polyTexture|fixed[1-4]?|half[1-4]?|float[1-4]?|lerp|dot)\b"))
                throw Invalid("a preprocessor macro changes the fragment operations");
            // Remove legacy sampler declarations after validating that every
            // lookup can be performed by the destination material. A texture
            // fetch in the vertex program cannot use the same substitution.
            if(Regex.IsMatch(code.Remove(start,end-start),@"\btex2D\s*\("))
                throw Invalid("use Texture2D.SampleLevel for vertex sampling");
            string vertexCode=Regex.Replace(code,@"\b(?:uniform\s+)?sampler2D\s+\w+\s*;","");
            var channels=string.Join("\n",streams.OrderBy(s=>s,StringComparer.Ordinal)
                .Select(s=>"StructuredBuffer<float4> _PolyStream"+s+";"));
            return Head+"\n"+channels+"\n"+vertexCode+"\n"+Tail.Replace("POLY_RESULT",result)
                .Replace("POLY_ARGUMENTS",declarations.ToString())
                .Replace("POLY_INVOKE",vertex+"("+string.Join(",",arguments)+")")
                .Replace("POLY_PIXEL",fragment)
                .Replace("POLY_POSITION",position.Groups[2].Value);
        }
    }
}
