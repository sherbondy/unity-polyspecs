using System;
using System.Collections.Generic;
using System.Globalization;
using System.Linq;
using System.Text;
using System.Text.RegularExpressions;
using Newtonsoft.Json.Linq;
using UnityEngine;
using UnityEngine.Rendering;

namespace PolySpecs.Editor
{
    // One source texel, up to eight independent SV_Target writes. This is
    // the same 4 x 5 affine representation used by the camera color pass.
    // Parse the data flow rather than measuring an arbitrary shader with
    // one RenderTexture bound, which would lose the other render targets.
    internal static class AttachmentProgram
    {
        static readonly TimeSpan Budget=TimeSpan.FromMilliseconds(150);
        static Regex RegexFor(string pattern)=>new Regex(pattern,RegexOptions.CultureInvariant,Budget);
        static readonly Regex Comments=RegexFor(@"//[^\r\n]*|/\*[\s\S]*?\*/");
        static readonly Regex Marker=RegexFor(@"\b(FRAMEBUFFER_INPUT_[A-Z_]+|SV_Target[1-9]\d*)\b");
        static readonly Regex Programs=RegexFor(@"\bHLSLPROGRAM\b([\s\S]*?)\bENDHLSL\b");
        static readonly Regex Entry=RegexFor(@"^#\s*pragma\s+(vertex|fragment)\s+([a-zA-Z_]\w*)$");
        static readonly Regex Include=RegexFor(@"^#\s*include\s+""Packages/com\.unity\.render-pipelines\.(universal/ShaderLibrary/Core|core/(?:ShaderLibrary/(?:GlobalSamplers|Common)|Runtime/Utilities/Blit))\.hlsl""$");
        static readonly Regex ShaderModel=RegexFor(@"^#\s*pragma\s+target\s+[2345]\.[05]$");
        static readonly Regex Tokens=RegexFor(@"[a-zA-Z_][a-zA-Z_0-9]*|(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?[hHfF]?|[^\s]");
        static readonly Regex Numeric=RegexFor(@"^(?:float|half|fixed)([1-4]?)$");
        static readonly Regex Name=RegexFor(@"^[A-Za-z_][A-Za-z_0-9]*$");
        static readonly Regex Semantic=RegexFor(@"^SV_Target([0-7]?)$");
        static NotSupportedException Gap(string what)=>new NotSupportedException("Full-screen attachments require "+what+".");

        // Ordinary camera blits can still use the measured response when
        // their vertex path, variants or arithmetic require a different model.
        internal static JObject Color(string source)
        {
            if(string.IsNullOrEmpty(source)||source.Length>262144||
                !source.Contains("_BlitTexture")&&!source.Contains("_MainTex"))return null;
            try{
                var clean=Comments.Replace(source," ");
                if(Marker.IsMatch(clean))return null;
                // The standard UnityCG image effect has a fixed vertex
                // function and uses the source texture's own filter mode.
                if(clean.Contains("CGPROGRAM")){
                    var cg=RegexFor(@"\bCGPROGRAM\b([\s\S]*?)\bENDCG\b");
                    if(cg.Matches(clean).Count!=1)return null;
                    clean=cg.Replace(clean,"HLSLPROGRAM$1ENDHLSL");
                }
                var passes=Parse(clean,true);
                if(passes.Count!=1||passes[0] is not JObject pass||pass["ops"]==null||
                    (pass["outputs"] as JArray)?.Count!=1||
                    (string)pass["input"]!="_BlitTexture"&&(string)pass["input"]!="_MainTex")return null;
                return pass;
            }catch(NotSupportedException){return null;}
            catch(RegexMatchTimeoutException){return null;}
        }

        internal static JArray Compile(string text)
        {
            if(string.IsNullOrEmpty(text)||!Marker.IsMatch(text))return null;
            if(text.Length>262144)throw Gap("a shader under 256 KiB");
            var source=Comments.Replace(text," ");
            if(!Marker.IsMatch(source))return null;
            return Parse(source);
        }

        // ShaderLab commands on SubShader apply to its passes. Commands
        // inside a Pass cannot provide defaults for siblings. Keep quoted
        // names, tags and property labels out of both scopes.
        static readonly Regex ShaderStrings=RegexFor(@"""(?:\\.|[^""\\])*""");
        static readonly Regex Blocks=RegexFor(@"\b(SubShader|Pass|Tags|Properties)\s*\{|[{}]");
        static readonly Regex StateTokens=RegexFor(@"\G\s*(?:(?:Name\s+"""")|(?:LOD\s+\d+)|"+
            @"(?<key>Blend|Lighting|ZWrite|Cull)\s+Off\b|(?<key>ZTest)\s+Always\b|\s+$)");
        static int State(string commands)
        {
            int mask=0;
            int index=0;
            while(index<commands.Length){
                var match=StateTokens.Match(commands,index);
                if(!match.Success||match.Index!=index||match.Length==0)
                    throw Gap("ZWrite Off, Cull Off and unconditional color output");
                switch(match.Groups["key"].Value){
                    case "ZWrite":mask|=1;break;
                    case "Cull":mask|=2;break;
                    case "ZTest":mask|=4;break;
                }
                index+=match.Length;
            }
            return mask;
        }

        static JArray Parse(string source,bool camera=false)
        {
            var passes=Programs.Matches(source);
            if(passes.Count<1||passes.Count>16)throw Gap("between one and sixteen explicit HLSL passes");
            // Mask program contents while retaining offsets to validate
            // that each block owns exactly one program.
            var states=ShaderStrings.Replace(Programs.Replace(source,m=>new string(' ',m.Length)),
                m=>"\"\""+new string(' ',m.Length-2));
            if(RegexFor(@"\b(?:UsePass|GrabPass|HLSLINCLUDE|CGINCLUDE|CGPROGRAM)\b").IsMatch(states))
                throw Gap("one subshader with explicit HLSL passes");
            var common=new StringBuilder();
            var local=new StringBuilder();
            var masks=new List<int>();
            int depth=0,sub=-1,pass=-1,skip=-1,start=0,passStart=-1;
            bool found=false;
            foreach(Match block in Blocks.Matches(states)){
                if(skip<0&&sub>=0)(pass>=0?local:common).Append(states,start,block.Index-start).Append(' ');
                start=block.Index+block.Length;
                if(block.Value=="}"){
                    if(depth==0)throw Gap("balanced ShaderLab blocks");
                    if(skip==depth)skip=-1;
                    else if(pass==depth){
                        if(masks.Count>=passes.Count||passes[masks.Count].Index<passStart||
                            passes[masks.Count].Index>=block.Index)throw Gap("one program per pass");
                        masks.Add(State(local.ToString()));local.Clear();pass=-1;
                    }else if(sub==depth)sub=-1;
                    depth--;
                    continue;
                }
                depth++;
                if(skip>=0)continue;
                switch(block.Groups[1].Value){
                    case "SubShader":
                        if(found||depth!=2)throw Gap("one subshader with explicit HLSL passes");
                        found=true;sub=depth;break;
                    case "Pass":
                        if(sub<0||depth!=sub+1)throw Gap("an explicit pass in the subshader");
                        pass=depth;passStart=start;break;
                    case "Properties":
                        if(sub>=0)throw Gap("a top-level properties block");
                        skip=depth;break;
                    case "Tags":skip=depth;break;
                    default:
                        if(sub>=0)throw Gap("known render state");
                        break;
                }
            }
            if(depth!=0||!found||masks.Count!=passes.Count)throw Gap("one program per pass");
            int shared=State(common.ToString());
            int required=camera?7:3;
            if(masks.Any(mask=>((shared|mask)&required)!=required))
                throw Gap("ZWrite Off, Cull Off and unconditional color output in each pass");
            var result=new JArray();
            foreach(Match program in passes)result.Add((JToken)ReadPass(program.Groups[1].Value)??JValue.CreateNull());
            if(!result.Any(p=>p is JObject))throw Gap("a single-sample pass");
            return result;
        }

        static JObject ReadPass(string source)
        {
            string vertex=null,fragment=null;
            bool blit=false,core=false,ms=false,image=false;
            var body=new StringBuilder();
            foreach(string raw in source.Replace('\r','\n').Split('\n')){
                var line=raw.Trim();
                if(!line.StartsWith("#",StringComparison.Ordinal)){body.AppendLine(line);continue;}
                var entry=Entry.Match(line);
                if(entry.Success){
                    if(entry.Groups[1].Value=="vertex"&&vertex==null)vertex=entry.Groups[2].Value;
                    else if(entry.Groups[1].Value=="fragment"&&fragment==null)fragment=entry.Groups[2].Value;
                    else throw Gap("unambiguous shader entry points");
                }else if(RegexFor(@"^#\s*include\s+""UnityCG\.cginc""$").IsMatch(line)){
                    image=true;
                }else if(Include.IsMatch(line)){
                    blit|=line.Contains("/Blit.hlsl");
                    core|=line.Contains("/Core.hlsl")||line.Contains("/Common.hlsl");
                }else if(line=="#pragma require msaatex")ms=true;
                else if(!ShaderModel.IsMatch(line))throw Gap("a fixed shader variant and standard URP includes");
            }
            if(vertex==null||fragment==null||!(core||image)||image&&(blit||core||ms))throw Gap("vertex and fragment entry points");
            // Keep the original pass numbering. An MSAA-only alternative
            // cannot be selected by the single-sample camera profile.
            if(ms&&source.Contains("LOAD_FRAMEBUFFER_INPUT_MS"))return null;
            return new Reader(body.ToString(),vertex,fragment,blit,image).Compile();
        }

        sealed class Reader
        {
            // The input texel is never an operand of this program. Each
            // coefficient is either a number or a reference to an earlier
            // scalar, so even repeated uses of a local have linear cost.
            readonly struct Term
            {
                internal readonly float Value;
                internal readonly int Ref;
                internal Term(float value,int slot=0){Value=value;Ref=slot;}
                internal bool Is(float value)=>Ref==0&&Value==value;
                internal JToken Pack()=>Ref==0?(JToken)new JValue(Value):new JArray(Ref-1);
            }
            readonly JArray ops=new JArray(),parameters=new JArray();
            readonly Dictionary<string,int> uniforms=new Dictionary<string,int>(StringComparer.Ordinal);
            Term Node(params object[] command)
            {
                if(ops.Count>=1024)throw Gap("at most 1024 uniform operations per pass");
                ops.Add(new JArray(command));
                return new Term(0,ops.Count);
            }
            void Declare(string type,string name)
            {
                int width=Width(type);
                if(width==0||name.Length>128||uniforms.Count>=64||samplers.Contains(name)||
                    uniforms.ContainsKey(name)||name==vertex||name==fragment)
                    throw Gap("up to 64 distinct material scalars or vectors");
                uniforms.Add(name,width);
                Want(";");
            }
            Term[][] Uniform(string name,int width)
            {
                int index=parameters.Count;
                parameters.Add(new JObject{{"name",name},{"width",width}});
                var bound=new Term[width][];
                for(int i=0;i<width;i++){
                    var row=bound[i]=new Term[5];
                    row[4]=Node("u",index,i);
                }
                values.Add(name,bound);
                return bound;
            }
            Term Binary(Term x,Term y,string op)
            {
                if(op=="/"&&y.Is(0))throw Gap("a nonzero divisor");
                if(x.Ref==0&&y.Ref==0){
                    float a=x.Value,b=y.Value;
                    float result=op switch {
                        "+"=>a+b, "-"=>a-b, "*"=>a*b, "/"=>a/b,
                        "min"=>Math.Min(a,b), "max"=>Math.Max(a,b),
                        _=>throw Gap("supported uniform arithmetic")
                    };
                    return new Term(Limit(result));
                }
                if(op=="*"&&(x.Is(0)||y.Is(0)))return default;
                if((op=="+"||op=="-")&&y.Is(0)||(op=="*"||op=="/")&&y.Is(1))return x;
                if(op=="+"&&x.Is(0)||op=="*"&&x.Is(1))return y;
                return Node(op,x.Pack(),y.Pack());
            }
            Term[][] Bound(Term[][] x,Term[][] y,string op)
            {
                int n=Math.Max(x.Length,y.Length);
                var a=Expand(x,n);var b=Expand(y,n);
                var result=new Term[n][];
                for(int i=0;i<n;i++){
                    if(!Literal(a[i])||!Literal(b[i]))throw Gap(op+" on uniform inputs only");
                    var r=result[i]=new Term[5];
                    r[4]=Binary(a[i][4],b[i][4],op);
                }
                return result;
            }
            readonly string[] tokens;
            readonly string vertex,fragment;
            string vertexInput,varying,vertexID,position,uv,target,input;
            string sampleName,uvAlias;
            int fetch=-1,cost,depth,offset;
            bool triangle,bilinear,loaded;
            readonly HashSet<int> declared=new HashSet<int>();
            readonly HashSet<string> samplers=new HashSet<string>();
            readonly Dictionary<string,int> fields=new Dictionary<string,int>();
            readonly Dictionary<string,Term[][]> values=new Dictionary<string,Term[][]>();
            readonly Dictionary<int,Term[]> outputs=new Dictionary<int,Term[]>();

            readonly bool image;
            internal Reader(string text,string vertex,string fragment,bool blit,bool image)
            {
                this.image=image;
                if(image){
                    if(vertex!="vert_img")throw Gap("the standard image effect vertex entry");
                    triangle=true;varying="v2f_img";position="pos";uv="uv";
                }
                if(text.Length>32768)throw Gap("a bounded source program");
                tokens=Tokens.Matches(text).Cast<Match>().Select(m=>m.Value).ToArray();
                if(tokens.Length>4096)throw Gap("at most 4096 tokens");
                this.vertex=vertex;this.fragment=fragment;
                if(blit){
                    if(vertex!="Vert")throw Gap("the standard blit vertex entry");
                    triangle=true;varying="Varyings";position="positionCS";uv="texcoord";
                    samplers.Add("_BlitTexture");
                }
            }

            string Peek=>offset<tokens.Length?tokens[offset]:"";
            string Read()=>offset<tokens.Length?tokens[offset++]:throw Gap("a complete pass");
            bool Take(string word){if(Peek!=word)return false;offset++;return true;}
            void Want(string word){if(!Take(word))throw Gap("'"+word+"' near token "+offset);}
            string Id(){string id=Read();if(!Name.IsMatch(id))throw Gap("a valid shader identifier");return id;}
            int Number(){string s=Read();return s.Length==1&&s[0]>='0'&&s[0]<='7'?s[0]-'0':throw Gap("an attachment from 0 to 7");}
            static int Output(string semantic)
            {
                if(!Semantic.IsMatch(semantic))throw Gap("SV_Target semantics");
                return semantic.Length==9?0:semantic[9]-'0';
            }
            static int Width(string type)
            {
                var m=Numeric.Match(type);
                return m.Success?(m.Groups[1].Length>0?m.Groups[1].Value[0]-'0':1):0;
            }

            internal JObject Compile()
            {
                while(Peek.Length!=0){
                    if(Take("struct")){Structure();continue;}
                    if(Take("TEXTURE2D_X")||Take("TEXTURE2D")){
                        Want("(");if(!samplers.Add(Id()))throw Gap("distinct texture identifiers");
                        Want(")");Want(";");continue;
                    }
                    if(Take("FRAMEBUFFER_INPUT_HALF")||Take("FRAMEBUFFER_INPUT_FLOAT")){
                        Want("(");if(!declared.Add(Number()))throw Gap("distinct framebuffer inputs");
                        Want(")");Want(";");continue;
                    }
                    if(Take("CBUFFER_START")){
                        Want("(");Want("UnityPerMaterial");Want(")");
                        while(!Take("CBUFFER_END"))Declare(Id(),Id());
                        Take(";");continue;
                    }
                    Take("uniform");
                    string type=Id(),name=Id();
                    if(image&&type=="sampler2D"){
                        if(name!="_MainTex"||!samplers.Add(name))throw Gap("one source sampler");
                        Want(";");continue;
                    }
                    if(Width(type)>0&&Peek==";"){Declare(type,name);continue;}
                    if(name==vertex){Vertex(type);continue;}
                    if(name!=fragment||!triangle)throw Gap("a full-screen triangle before the fragment entry");
                    Fragment(type);
                    if(Peek.Length!=0)throw Gap("one final fragment entry");
                    break;
                }
                if(!loaded||outputs.Count==0)throw Gap("a texture input and at least one output");
                var items=new JArray();
                for(int i=0;i<=outputs.Keys.Max();i++)
                    items.Add(outputs.TryGetValue(i,out var row)?(JToken)new JArray(row.Select(x=>x.Pack())):JValue.CreateNull());
                var record=new JObject{{"outputs",items}};
                if(parameters.Count!=0){record["ops"]=ops;record["parameters"]=parameters;}
                if(fetch>=0)record["fetch"]=fetch;
                else{record["input"]=sampleName;if(!image)record["bilinear"]=bilinear;}
                return record;
            }

            void Structure()
            {
                string type=Id();Want("{");
                bool attr=false,screen=false,colors=false;
                while(!Take("}")){
                    if(Take("UNITY_VERTEX_INPUT_INSTANCE_ID")||Take("UNITY_VERTEX_OUTPUT_STEREO")){Take(";");continue;}
                    string kind=Id(),field=Id();Want(":");string semantic=Id();Want(";");
                    if(semantic=="SV_VertexID"&&kind=="uint"&&vertexID==null){vertexID=field;attr=true;}
                    else if(semantic=="SV_POSITION"&&Width(kind)==4&&position==null){position=field;screen=true;}
                    else if(semantic=="TEXCOORD0"&&Width(kind)==2&&uv==null){uv=field;screen=true;}
                    else if(Width(kind)==4&&Semantic.IsMatch(semantic)){
                        int slot=Output(semantic);
                        if(fields.ContainsValue(slot)||fields.ContainsKey(field))throw Gap("distinct color outputs");
                        fields.Add(field,slot);colors=true;
                    }else throw Gap("full-screen vertex attributes, varyings or color outputs");
                }
                Want(";");
                if(attr&&!screen&&!colors&&vertexInput==null)vertexInput=type;
                else if(screen&&!attr&&!colors&&position!=null&&varying==null)varying=type;
                else if(colors&&!attr&&!screen&&target==null)target=type;
                else throw Gap("separate vertex, varying and output structures");
            }

            void Vertex(string type)
            {
                if(triangle||type!=varying||vertexInput==null)throw Gap("one full-screen triangle vertex function");
                Want("(");Want(vertexInput);string arg=Id();Want(")");Want("{");Want(varying);
                string temp=Id();Want(";");
                bool pos=false,coord=false;
                while(!Take("return")){
                    if(Take("UNITY_SETUP_INSTANCE_ID")){Want("(");Want(arg);Want(")");Want(";");continue;}
                    if(Take("UNITY_INITIALIZE_VERTEX_OUTPUT_STEREO")){Want("(");Want(temp);Want(")");Want(";");continue;}
                    Want(temp);Want(".");string name=Id();Want("=");
                    if(name==position&&!pos){Want("GetFullScreenTriangleVertexPosition");pos=true;}
                    else if(name==uv&&!coord){Want("GetFullScreenTriangleTexCoord");coord=true;}
                    else throw Gap("direct mapping from the vertex ID");
                    Want("(");Want(arg);Want(".");Want(vertexID);Want(")");Want(";");
                }
                Want(temp);Want(";");Want("}");
                if(!pos||uv!=null&&!coord)throw Gap("initialized screen-space varyings");
                triangle=true;
            }

            void Fragment(string type)
            {
                bool multi=type==target;
                if(!multi&&Width(type)!=4)throw Gap("an RGBA return value");
                Want("(");Want(varying);input=Id();Want(")");
                int slot=0;
                if(Take(":")){
                    string semantic=Id();
                    if(multi&&semantic!="SV_Target")throw Gap("target semantics on the output fields");
                    slot=Output(semantic);
                }else if(!multi)throw Gap("a color semantic");
                Want("{");
                string output=null;
                while(!Take("return")){
                    if(Take("UNITY_SETUP_STEREO_EYE_INDEX_POST_VERTEX")){
                        Want("(");Want(input);Want(")");Want(";");continue;
                    }
                    if(multi&&Take(type)){
                        if(output!=null)throw Gap("a single output structure");
                        output=Id();Want(";");continue;
                    }
                    if(output!=null&&Take(output)){
                        Want(".");
                        if(!fields.TryGetValue(Id(),out var index))throw Gap("a declared output");
                        Want("=");Write(index,Expr());Want(";");continue;
                    }
                    Take("const");int width=Width(Id());
                    if(width==0)throw Gap("numeric fragment locals");
                    string local=Id();Want("=");
                    if(local==input||local==output||local==uvAlias||values.ContainsKey(local)||uniforms.ContainsKey(local))throw Gap("distinct local names");
                    if(width==2&&Peek==input&&uv!=null){
                        if(uvAlias!=null)throw Gap("one unmodified UV alias");
                        Coord(false);uvAlias=local;
                    }else values.Add(local,Expand(Expr(),width));
                    Want(";");
                }
                if(multi){
                    if(output==null||fields.Count!=outputs.Count)throw Gap("all declared color outputs to be initialized");
                    Want(output);
                }else Write(slot,Expr());
                Want(";");Want("}");
            }
            void Write(int index,Term[][] value)
            {
                if(outputs.ContainsKey(index))throw Gap("one write per target");
                outputs.Add(index,Expand(value,4).SelectMany(x=>x).ToArray());
            }
            void Coord(bool framebuffer)
            {
                if(!framebuffer&&uvAlias!=null&&Take(uvAlias))return;
                Want(input);Want(".");Want(framebuffer?position:uv);
                if(framebuffer){Want(".");Want("xy");}
                else if(Take("."))Want("xy");
            }

            // Rows hold coefficients for R, G, B, A and a constant. Every
            // operation returns a new row. Copies and repeated swizzles can
            // safely share the same source vectors.
            static Term[][] Expand(Term[][] a,int n)
            {
                if(a.Length==n)return a;
                if(a.Length==1)return Enumerable.Repeat(a[0],n).ToArray();
                throw Gap("matching vector widths");
            }
            static float Limit(float f)=>float.IsNaN(f)||float.IsInfinity(f)||Math.Abs(f)>65504?
                throw Gap("finite coefficients in half precision"):f;
            static Term[] Unit(int i,float scale=1){var a=new Term[5];a[i]=new Term(Limit(scale));return a;}
            static bool Literal(Term[] x)=>x[0].Is(0)&&x[1].Is(0)&&x[2].Is(0)&&x[3].Is(0);
            Term[][] Apply(Term[][] left,Term[][] right,string op)
            {
                int n=Math.Max(left.Length,right.Length);
                var a=Expand(left,n);var b=Expand(right,n);
                var result=new Term[n][];
                for(int i=0;i<n;i++){
                    var x=a[i];var y=b[i];
                    if(op=="*"&&!Literal(y)){
                        if(!Literal(x))throw Gap("an affine product");
                        (x,y)=(y,x);
                    }
                    if(op=="/"&&(!Literal(y)||y[4].Is(0)))throw Gap("a nonzero constant divisor");
                    var r=result[i]=new Term[5];
                    for(int j=0;j<5;j++)
                        r[j]=Binary(x[j],op=="*"||op=="/"?y[4]:y[j],op);
                }
                return result;
            }
            static int Rank(string op)=>op=="+"||op=="-"?1:op=="*"||op=="/"?2:0;
            Term[][] Expr(int min=1)
            {
                if(++depth>32||++cost>512)throw Gap("bounded arithmetic");
                Term[][] value;
                if(Take("-"))value=Apply(new[]{Unit(4,-1)},Expr(3),"*");
                else if(Take("+"))value=Expr(3);
                else if(Take("(")){value=Expr();Want(")");}
                else value=Atom(Read());
                while(Take(".")){
                    var s=Id();
                    if(s.Length>4)throw Gap("a valid component mask");
                    string names="xyzw".Contains(s[0])?"xyzw":"rgba";
                    var pick=new Term[s.Length][];
                    for(int i=0;i<s.Length;i++){
                        int j=names.IndexOf(s[i]);
                        if(j<0||j>=value.Length)throw Gap("a valid component mask");
                        pick[i]=value[j];
                    }
                    value=pick;
                }
                while(Rank(Peek)>=min){
                    var op=Read();
                    value=Apply(value,Expr(Rank(op)+1),op);
                }
                depth--;return value;
            }
            Term[][] Atom(string word)
            {
                if(values.TryGetValue(word,out var local))return local;
                if(uniforms.TryGetValue(word,out int width))return Uniform(word,width);
                if((char.IsDigit(word[0])||word[0]=='.')&&
                    float.TryParse(word.TrimEnd('h','f','H','F'),NumberStyles.Float,CultureInfo.InvariantCulture,out var number))
                    return new[]{Unit(4,number)};
                Want("(");
                if(image&&word=="tex2D"){
                    Want("_MainTex");Want(",");Coord(false);Want(")");
                    if(!samplers.Contains("_MainTex"))throw Gap("declared image effect sampler");
                    sampleName="_MainTex";loaded=true;
                    return new[]{Unit(0),Unit(1),Unit(2),Unit(3)};
                }
                if(!image&&(word=="LOAD_FRAMEBUFFER_INPUT"||word=="SAMPLE_TEXTURE2D_X"||word=="SAMPLE_TEXTURE2D")){
                    if(word=="LOAD_FRAMEBUFFER_INPUT"){
                        int slot=Number();
                        if(!declared.Contains(slot)||loaded&&slot!=fetch)throw Gap("one declared input attachment");
                        fetch=slot;Want(",");Coord(true);
                    }else{
                        string key=Id();Want(",");string mode=Id();
                        bool linear=mode=="sampler_LinearClamp"||mode=="sampler_LinearRepeat";
                        if(!linear&&mode!="sampler_PointClamp"&&mode!="sampler_PointRepeat")throw Gap("a point or linear screen sampler");
                        if(!samplers.Contains(key)||loaded&&(key!=sampleName||linear!=bilinear))throw Gap("one source texture and sampler");
                        sampleName=key;bilinear=linear;Want(",");Coord(false);
                    }
                    Want(")");loaded=true;
                    return new[]{Unit(0),Unit(1),Unit(2),Unit(3)};
                }
                var x=Expr();
                int n=Width(word);
                if(n>0){
                    var items=new List<Term[]>(x);
                    while(Take(",")){
                        items.AddRange(Expr());
                        if(items.Count>n)throw Gap("a correctly sized vector constructor");
                    }
                    Want(")");
                    return Expand(items.ToArray(),n);
                }
                if(word=="saturate"){
                    Want(")");
                    return Bound(Bound(x,new[]{Unit(4,0)},"max"),new[]{Unit(4,1)},"min");
                }
                Want(",");var y=Expr();
                if(word=="min"||word=="max"){Want(")");return Bound(x,y,word);}
                if(word=="dot"){
                    Want(")");
                    var product=Apply(x,y,"*");
                    var sum=new[]{Unit(4,0)};
                    foreach(var r in product)sum=Apply(sum,new[]{r},"+");
                    return sum;
                }
                Want(",");var z=Expr();Want(")");
                if(word=="lerp")return Apply(x,Apply(Apply(y,x,"-"),z,"*"),"+");
                if(word=="clamp")return Bound(Bound(x,y,"max"),z,"min");
                if(word=="mad")return Apply(Apply(x,y,"*"),z,"+");
                throw Gap("vector construction, dot, lerp, mad or bounded uniform arithmetic");
            }
        }
    }

    internal sealed partial class SceneCompiler
    {
        static void ValidateParameters(Shader shader,JObject program)
        {
            if(program?["parameters"] is not JArray inputs)return;
            foreach(JObject parameter in inputs){
                string name=(string)parameter["name"];
                int index=shader.FindPropertyIndex(name);
                if(index<0)throw new NotSupportedException("Declare the material property "+name+" in ShaderLab.");
                var type=shader.GetPropertyType(index);
                bool scalar=type is ShaderPropertyType.Range or ShaderPropertyType.Float;
                if((scalar?1:4)!=(int)parameter["width"]||
                    !scalar&&type!=ShaderPropertyType.Vector&&type!=ShaderPropertyType.Color)
                    throw new NotSupportedException("Use a matching Float, Range, Vector or Color declaration for "+name+".");
                bool gamma=type==ShaderPropertyType.Color||(shader.GetPropertyFlags(index)&ShaderPropertyFlags.Gamma)!=0;
                if(gamma)parameter["gamma"]=true;
                if(type==ShaderPropertyType.Color)parameter["color"]=true;
                if(scalar)parameter["initial"]=shader.GetPropertyDefaultFloatValue(index);
                else{
                    var value=shader.GetPropertyDefaultVectorValue(index);
                    parameter["initial"]=new JArray(value.x,value.y,value.z,value.w);
                }
            }
        }
        void BindParameters(Material material,JObject surface,string path)
        {
            var name=material.shader.name;
            if(data["attachmentPasses"]?[name] is not JArray entries)return;
            string id=surface["materialId"].ToString();
            if(data["passMaterials"]?[id]!=null)return;
            var inputs=new JObject();
            foreach(var entry in entries.OfType<JObject>()){
                if(entry["parameters"] is not JArray parameters)continue;
                foreach(JObject p in parameters){
                    string key=(string)p["name"];
                    if(inputs[key]!=null)continue;
                    if((int)p["width"]==1)inputs[key]=material.GetFloat(key);
                    else{
                        Vector4 value=(bool?)p["color"]==true?(Vector4)material.GetColor(key):material.GetVector(key);
                        inputs[key]=new JArray(value.x,value.y,value.z,value.w);
                    }
                }
            }
            // A pass with only a texture or framebuffer input has no scalar
            // uniforms. Keep its shader identity even if Material.shader is
            // stripped, so each draw can select its own input and outputs.
            assets.panelMaterials.Add(material);
            data["passMaterials"]??=new JObject();
            data["passMaterials"][id]=new JObject{{"shader",name},{"inputs",inputs}};
            if(!inputs.HasValues)return;
            report.Warn("PS193",path,"Compiled full-screen material "+material.name+". Live properties include "+
                string.Join(", ",inputs.Properties().Select(p=>p.Name))+". Compare the result in Preview.");
        }
        bool RegisterAttachments(Shader shader,string body)
        {
            if(data["attachmentPasses"]?[shader.name]!=null)return true;
            var passes=AttachmentProgram.Compile(body);
            if(passes==null){
                var ordinary=AttachmentProgram.Color(body);
                if(ordinary==null||shader.passCount!=1)return false;
                if((string)ordinary["input"]=="_MainTex"){
                    int source=shader.FindPropertyIndex("_MainTex");
                    if(source<0||shader.GetPropertyType(source)!=ShaderPropertyType.Texture||
                        shader.GetPropertyTextureDimension(source)!=TextureDimension.Tex2D)return false;
                }
                try{ValidateParameters(shader,ordinary);}
                catch(NotSupportedException){return false;}
                ordinary["blit"]=true;
                passes=new JArray(ordinary);
            }else{
                foreach(var entry in passes.OfType<JObject>())ValidateParameters(shader,entry);
            }
            scripts.EnableColorPass();
            data["attachmentPasses"]??=new JObject();
            data["attachmentPasses"][shader.name]=passes;
            data["linearPasses"]=QualitySettings.activeColorSpace==ColorSpace.Linear;
            return true;
        }
    }
}
