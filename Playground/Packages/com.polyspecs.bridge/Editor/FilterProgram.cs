using System;
using System.Collections.Generic;
using System.Linq;
using System.Text;
using System.Text.RegularExpressions;

namespace PolySpecs.Editor
{
    internal sealed partial class PanelShader
    {
        // A post-processing pass has a fixed input quad. Only fragment
        // expressions and named numeric material inputs vary. Parse those
        // expressions with the same typed frontend as a Shader Graph node.
        internal sealed class FilterKernel
        {
            internal readonly List<(string name,int width)> inputs=new List<(string,int)>();
            internal string body;
        }

        internal static FilterKernel ReadFilter(string source,int index)
        {
            if(string.IsNullOrWhiteSpace(source)||source.Length>262144||source.IndexOf('\0')>=0)
                throw Gap("missing or oversized filter program");
            const RegexOptions flags=RegexOptions.CultureInvariant;
            var limit=TimeSpan.FromMilliseconds(150);
            Match Match(string text,string pattern)=>Regex.Match(text,pattern,flags,limit);
            try{
                var clean=Regex.Replace(source,@"//[^\r\n]*|/\*[\s\S]*?\*/"," ",flags,limit);
                if(Match(clean,@"\b(?:UsePass|GrabPass|CGINCLUDE|HLSLINCLUDE|FallBack)\b|/\*|\*/").Success||
                    Regex.Matches(clean,@"\bSubShader\b",flags,limit).Count!=1)throw Gap("filter must have one explicit subshader");
                var programs=Regex.Matches(clean,@"\b(CG|HLSL)PROGRAM\b([\s\S]*?)\bEND\1\b",flags,limit);
                if(index<0||index>=programs.Count||programs.Count>16||
                    Regex.Matches(clean,@"\bPass\s*\{",flags,limit).Count!=programs.Count)throw Gap("filter pass index");
                var output=new StringBuilder();
                string vertex=null,fragment=null;
                bool condition=false,active=true,alternate=false,include=false;
                foreach(var raw in programs[index].Groups[2].Value.Replace("\r\n","\n").Replace('\r','\n').Split('\n')){
                    var line=raw.Trim();
                    if(!line.StartsWith("#",StringComparison.Ordinal)){
                        if(active)output.AppendLine(line);
                        continue;
                    }
                    // Panel passes exchange premultiplied display colors.
                    // Select the gamma-output branch in the Lens.
                    if(Match(line,@"^#\s*(?:if\s+(?:_UIE_OUTPUT_LINEAR|defined\s*\(\s*_UIE_OUTPUT_LINEAR\s*\))|ifdef\s+_UIE_OUTPUT_LINEAR)$").Success){
                        if(condition)throw Gap("nested filter condition");
                        condition=true;active=false;alternate=false;
                        continue;
                    }
                    if(condition&&!alternate&&Match(line,@"^#\s*else$").Success){active=true;alternate=true;continue;}
                    if(condition&&Match(line,@"^#\s*endif$").Success){active=true;condition=false;continue;}
                    if(condition)throw Gap("unexpected filter directive");
                    var entry=Match(line,@"^#\s*pragma\s+(vertex|fragment)\s+([A-Za-z_][A-Za-z_0-9]{0,127})$");
                    if(entry.Success){
                        if(entry.Groups[1].Value=="vertex"&&vertex==null)vertex=entry.Groups[2].Value;
                        else if(entry.Groups[1].Value=="fragment"&&fragment==null)fragment=entry.Groups[2].Value;
                        else throw Gap("duplicate filter entry point");
                    }else if(Match(line,@"^#\s*include\s+""UnityUIEFilter\.cginc""$").Success)include=true;
                    else if(!Match(line,@"^#\s*(?:include\s+""UnityCG\.cginc""|pragma\s+(?:target\s+[2345]\.[05]|multi_compile\s+_{1,2}\s+_UIE_OUTPUT_LINEAR))$").Success)
                        throw Gap("unsupported filter directive");
                }
                if(condition||vertex==null||fragment==null||vertex==fragment||!include)throw Gap("filter entry points or includes");
                return Stage.CompileFilter(output.ToString(),vertex,fragment);
            }catch(RegexMatchTimeoutException){throw Gap("filter parser time limit");}
        }

        sealed partial class Stage
        {
            Stage(){}
            internal static FilterKernel CompileFilter(string source,string vertex,string fragment)
            {
                var stage=new Stage();
                var result=new FilterKernel();
                new InlineMath(stage,source,vertex,fragment,result);
                result.body=stage.Code;
                return result;
            }

            sealed partial class InlineMath
            {
                readonly FilterKernel filter;
                readonly Dictionary<string,Expr[]> matrices=new Dictionary<string,Expr[]>();
                string varying,positionField,uvField,rectField,pixelIn;
                bool returned,texture,quad;
                internal InlineMath(Stage owner,string text,string vertex,string fragment,FilterKernel kernel)
                {
                    if(text.Length==0||text.Length>32768)throw Error("filter size");
                    stage=owner;source=text;filter=kernel;
                    stopped=stage.Temp(new Expr("0.0"));
                    Advance();
                    while(token.Length>0&&!returned){
                        if(Take("struct"))Varyings();
                        else if(varying!=null&&Take(varying))Vertex(vertex);
                        else if(Take("sampler2D")){
                            if(texture)throw Error("duplicate sampler");
                            Require("_MainTex");Require(";");texture=true;
                        }else if(Take("static")){
                            Require("const");
                            MatrixConstants();
                        }else{
                            Take("uniform");
                            int width=RealWidth(Read());
                            string name=Identifier();
                            if(name==fragment){
                                if(!quad||!texture||width!=4)throw Error("filter return type or vertex pass");
                                Require("(");Require(varying);pixelIn=Identifier();Require(")");Require(":");
                                if(!Take("SV_Target"))Require("SV_Target0");
                                if(token!="{")throw Error("filter fragment body");
                                Block();
                                if(!returned)throw Error("missing filter output");
                            }else{
                                RecordInput(name,width);
                                while(Take(","))RecordInput(Identifier(),width);
                                Require(";");
                            }
                        }
                    }
                    if(!returned||token.Length>0)throw Error("expected one filter fragment");
                }
                string Identifier()
                {
                    var id=Read();
                    if(!Name(id))throw Error("invalid filter name");
                    return id;
                }
                static int RealWidth(string type)
                {
                    int width=Width(type);
                    if(width==0||Group(type)!=Family.Real)throw Error("filter material type");
                    return width;
                }
                void Varyings()
                {
                    if(varying!=null)throw Error("duplicate filter varyings");
                    varying=Identifier();
                    Require("{");
                    while(!Take("}")){
                        Take("nointerpolation");
                        string kind=Read(),name=Identifier();
                        Require(":");
                        if(Take("SV_POSITION")&&kind=="float4"&&positionField==null)positionField=name;
                        else if(Take("TEXCOORD0")&&kind=="float2"&&uvField==null)uvField=name;
                        else if(Take("TEXCOORD1")&&kind=="uint"&&rectField==null)rectField=name;
                        else throw Error("unsupported filter varying");
                        Require(";");
                    }
                    Require(";");
                    if(positionField==null||uvField==null)throw Error("filter needs position and UV");
                }
                void Vertex(string vertex)
                {
                    if(quad)throw Error("duplicate filter vertex");
                    Require(vertex);Require("(");Require("FilterVertexInput");
                    string input=Identifier();
                    Require(")");Require("{");Require(varying);string output=Identifier();Require(";");
                    var fields=new HashSet<string>();
                    while(!Take("return")){
                        Require(output);Require(".");string member=Identifier();Require("=");
                        if(!fields.Add(member))throw Error("multiple varying assignments");
                        if(member==positionField){
                            Require("UnityObjectToClipPos");Require("(");Require(input);Require(".");Require("vertex");Require(")");
                        }else if(member==uvField){
                            bool transformed=Take("TRANSFORM_TEX");
                            if(transformed)Require("(");
                            Require(input);Require(".");Require("uv");
                            if(transformed){Require(",");Require("_MainTex");Require(")");}
                        }else if(member==rectField){
                            Require("GetFilterRectIndex");Require("(");Require(input);Require(")");
                        }else throw Error("filter vertex transformation");
                        Require(";");
                    }
                    Require(output);Require(";");Require("}");
                    if(!fields.Contains(positionField)||!fields.Contains(uvField)||rectField!=null&&!fields.Contains(rectField))
                        throw Error("missing varying assignment");
                    quad=true;
                }
                void RecordInput(string name,int width)
                {
                    if(locals.ContainsKey(name)||matrices.ContainsKey(name))throw Error("duplicate filter property");
                    Expr value;
                    if(name=="_MainTex_TexelSize"&&width==4)value=new Expr("fxTexelInput",4);
                    else if(name=="_MainTex_ST"&&width==4)value=new Expr("vec4(1.0,1.0,0.0,0.0)",4);
                    else{
                        if(filter.inputs.Count>=12)throw Error("filter uniform limit");
                        value=new Expr("fxBind"+filter.inputs.Count+"Input",4).Cast(width);
                        filter.inputs.Add((name,width));
                    }
                    var temp=stage.Temp(value);
                    locals.Add(name,temp);assigned.Add(temp.code);
                }
                // HLSL scalar constructors list matrix elements by row.
                // Keep rows explicit so neither API's storage convention
                // can silently transpose a filter-space transform.
                void MatrixConstants()
                {
                    string kind=Read();
                    int size=kind=="float2x2"||kind=="half2x2"?2:
                        kind=="float3x3"||kind=="half3x3"?3:kind=="float4x4"||kind=="half4x4"?4:0;
                    if(size==0)throw Error("expected a constant square matrix");
                    do{
                        string name=Identifier();
                        if(matrices.ContainsKey(name)||locals.ContainsKey(name))throw Error("duplicate filter constant");
                        Require("=");Require(kind);Require("(");
                        var rows=new Expr[size];
                        for(int i=0;i<size;i++){
                            var components=new string[size];
                            for(int j=0;j<size;j++){
                                if(i+j>0)Require(",");
                                bool minus=Take("-");
                                if(!minus)Take("+");
                                components[j]=(minus?"-":"")+LiteralTerm(Read()).Real().code;
                            }
                            rows[i]=stage.Temp(new Expr(Type(size)+"("+string.Join(",",components)+")",size));
                        }
                        Require(")");matrices.Add(name,rows);
                    }while(Take(","));
                    Require(";");
                }
                Expr Product()
                {
                    Require("(");
                    if(raster!=null&&(token=="unity_ObjectToWorld"||token=="unity_WorldToObject"))
                        return SurfaceMatrix();
                    bool left=matrices.TryGetValue(token,out var rows);
                    Expr v;
                    if(left){Advance();Require(",");v=Value().Real();}
                    else{
                        v=Value().Real();Require(",");
                        if(!matrices.TryGetValue(Identifier(),out rows))throw Error("matrix required");
                    }
                    Require(")");
                    if(v.width!=rows.Length)throw Error("matrix dimensions");
                    v=stage.Result(v);
                    if(left)return new Expr(Type(v.width)+"("+string.Join(",",rows.Select(r=>"dot("+r+","+v+")"))+")",v.width);
                    return new Expr("("+string.Join("+",rows.Select((r,i)=>r+"*"+v+"."+"xyzw"[i]))+")",v.width);
                }
                Expr FilterInput(string word)
                {
                    if(word==pixelIn){
                        Require(".");Require(uvField);
                        return new Expr("fxUV",2);
                    }
                    if(word=="mul")return Product();
                    Require("(");
                    Expr result;
                    if(word=="tex2D"){
                        Require("_MainTex");Require(",");
                        var uv=Value().Real();
                        if(uv.width!=2)throw Error("sample UV");
                        result=new Expr("baseTexture.sample("+uv+")",4);
                    }else if(word=="GetFilterUVRect"){
                        if(rectField==null)throw Error("filter rect index");
                        Require(pixelIn);Require(".");Require(rectField);
                        result=new Expr("fxRegionInput",4);
                    }else if(word=="UIEGetFilterInputScaleOffset")result=new Expr("vec4(1.0,1.0,0.0,0.0)",4);
                    else if(word=="UIEGetFilterInputUVRect")result=new Expr("vec4(fxRegionInput.xy,fxRegionInput.xy+fxRegionInput.zw)",4);
                    else{
                        var uv=Value().Real();Require(",");
                        var texels=Value().Real();
                        if(uv.width!=2||texels.width!=4)throw Error("clamp coordinates");
                        var half=stage.Result(new Expr("("+texels+").xy*0.5",2));
                        result=new Expr("clamp("+uv+",fxRegionInput.xy+"+half+",fxRegionInput.xy+fxRegionInput.zw-"+half+")",2);
                    }
                    Require(")");
                    return result;
                }
                void FilterReturn()
                {
                    if(nesting!=1||returned)throw Error("expected a final return");
                    var color=Value().Real();Require(";");
                    if(color.width!=4||token!="}")throw Error("expected an RGBA output");
                    stage.Emit("result = "+color+";");
                    returned=true;
                }
            }
        }
    }
}
