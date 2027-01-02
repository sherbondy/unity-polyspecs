using System;
using System.Collections.Generic;
using System.Linq;
using System.Text;
using System.Text.RegularExpressions;
using Newtonsoft.Json.Linq;
using UnityEngine;

namespace PolySpecs.Editor
{
    internal sealed partial class PanelShader
    {
        // Parse a single raster pass into the same bounded expression language
        // and Lens bindings as Shader Graph. No project text is copied to GLSL.
        sealed class RasterSource
        {
            internal string vertex,fragment;
            internal readonly StringBuilder text=new StringBuilder();
            internal readonly IReadOnlyDictionary<string,string> properties;
            internal readonly int[] state;

            internal RasterSource(string body,IReadOnlyDictionary<string,string> properties)
            {
                if(string.IsNullOrWhiteSpace(body)||body.Length>262144||body.IndexOf('\0')>=0)
                    throw Gap("missing or oversized mesh program");
                this.properties=properties;
                const RegexOptions flags=RegexOptions.CultureInvariant;
                var limit=TimeSpan.FromMilliseconds(160);
                Match Find(string s,string pattern)=>Regex.Match(s,pattern,flags,limit);
                int Count(string s,string pattern)=>Regex.Matches(s,pattern,flags,limit).Count;
                var clean=Regex.Replace(body,@"//[^\r\n]*|/\*[\s\S]*?\*/"," ",flags,limit);
                if(Count(clean,@"\bSubShader\b")!=1||Count(clean,@"\bPass\s*\{")!=1||
                    Find(clean,@"\b(?:UsePass|GrabPass|CGINCLUDE|HLSLINCLUDE|AlphaTest|Fog|SetTexture|BindChannels|Lighting|ColorMaterial)\b|/\*|\*/").Success)
                    throw Gap("expected one explicit unlit pass");
                if(Find(clean,@"(?i)""LightMode""\s*=\s*""(?!SRPDefaultUnlit""|UniversalForward(?:Only)?""|Always"")").Success)
                    throw Gap("unsupported mesh pass light mode");
                const string pattern=@"\b(CG|HLSL)PROGRAM\b([\s\S]*?)\bEND\1\b";
                var pass=Find(clean,pattern);
                if(!pass.Success||Count(clean,pattern)!=1)throw Gap("expected one raster program");
                var states=KernelCompiler.TextureStates(clean,true);
                if(states.Length!=1||states[0].Count!=10||states[0].Any(s=>s.Type!=JTokenType.Integer))
                    throw Gap("dynamic or invalid mesh render state");
                state=states[0].Select(s=>(int)s).ToArray();
                foreach(var raw in pass.Groups[2].Value.Replace("\r\n","\n").Replace('\r','\n').Split('\n')){
                    string line=raw.Trim();
                    if(!line.StartsWith("#",StringComparison.Ordinal)){text.AppendLine(line);continue;}
                    var entry=Find(line,@"^#\s*pragma\s+(vertex|fragment)\s+([A-Za-z_][A-Za-z_0-9]{0,127})$");
                    if(entry.Success){
                        if(entry.Groups[1].Value=="vertex"&&vertex==null)vertex=entry.Groups[2].Value;
                        else if(entry.Groups[1].Value=="fragment"&&fragment==null)fragment=entry.Groups[2].Value;
                        else throw Gap("duplicate mesh entry point");
                    }else if(!Find(line,@"^#\s*(?:include\s+""(?:UnityCG\.cginc|Packages/com\.unity\.render-pipelines\.universal/ShaderLibrary/Core\.hlsl)""|pragma\s+(?:target\s+[2345]\.[05]|multi_compile_instancing))$").Success)
                        throw Gap("mesh shader needs an unsupported include or variant");
                }
                if(vertex==null||fragment==null||vertex==fragment||text.Length==0||text.Length>32768)
                    throw Gap("mesh entry points or source size");
            }
        }

        internal static PanelShader ReadSurface(string name,string source,ColorSpace space,IReadOnlyDictionary<string,string> properties)
        {
            try{return new PanelShader(name,new RasterSource(source,properties),space);}
            catch(RegexMatchTimeoutException){throw Gap("mesh parser time limit");}
        }
        PanelShader(string name,RasterSource pass,ColorSpace space)
        {
            id=name;mesh=true;linear=space==ColorSpace.Linear;
            var s=pass.state;
            if(s[4]!=0||s[5]!=0||s[6]!=15||s[8] is not (2 or 4 or 8))
                throw Gap("unsupported blend operation, color mask or depth comparison");
            face=s[7];ztest=s[8];zwrite=s[9]==1?1:2;
            if(s[0]==1&&s[1]==0&&s[2]==1&&s[3]==0)transparent=false;
            else{
                transparent=true;
                if(s[3]!=s[1]||s[2]!=s[0]&&s[2]!=1)throw Gap("separate blend factors");
                blend=(s[0],s[1]) switch {
                    (5,10)=>0,(1,10)=>1,(1,1)=>2,(2,0)=>3,
                    _=>throw Gap("unsupported blend factors")
                };
            }
            vertex=new Stage(this,true);
            fragment=new Stage(this,false);
            fragment.CompileSurface(pass);
            if(inputs.Count(i=>i.Sampler)>12||inputs.Count>64)throw Gap("mesh material parameter limit");
        }

        sealed partial class Stage
        {
            internal void CompileSurface(RasterSource pass)=>new InlineMath(this,pass);
            sealed partial class InlineMath
            {
                readonly RasterSource raster;
                readonly Dictionary<string,Dictionary<string,(string semantic,int width)>> records=new();
                readonly Dictionary<string,int> uniforms=new();
                readonly HashSet<string> samplers=new();
                readonly Dictionary<string,Expr> interpolated=new();
                readonly Dictionary<string,Expr> vertexFields=new();
                readonly HashSet<string> screenTextures=new();
                string vertexIn,vertexOut,attributes;
                bool cbuffer,positionWritten,directPosition;

                internal InlineMath(Stage owner,RasterSource pass)
                {
                    source=pass.text.ToString();raster=pass;stage=owner;
                    stopped=new Expr("0.0");
                    Advance();
                    while(token.Length>0&&!returned){
                        if(Take("struct")){ReadRecord();continue;}
                        if(Take("CBUFFER_START")){
                            if(cbuffer)throw Error("nested constant buffer");
                            Require("(");Require("UnityPerMaterial");Require(")");
                            cbuffer=true;continue;
                        }
                        if(Take("CBUFFER_END")){
                            if(!cbuffer)throw Error("unexpected end of constant buffer");
                            cbuffer=false;continue;
                        }
                        if(Take("UNITY_DECLARE_SCREENSPACE_TEXTURE")){
                            // In stereo this declaration may denote an array. A
                            // regular 2D sample cannot select the correct eye.
                            Require("(");var key=Identifier();Require(")");Require(";");
                            DeclareSurface(key,0);screenTextures.Add(key);
                            continue;
                        }
                        if(Take("TEXTURE2D")){
                            Require("(");DeclareSurface(Identifier(),0);Require(")");Require(";");
                            continue;
                        }
                        if(Take("SAMPLER")){
                            Require("(");
                            if(!samplers.Add(Identifier()))throw Error("duplicate sampler");
                            Require(")");Require(";");continue;
                        }
                        if(Take("static")){Require("const");MatrixConstants();continue;}
                        Take("uniform");
                        string type=Read(),name=Identifier();
                        if(name==pass.vertex){
                            if(cbuffer||varying!=null)throw Error("invalid mesh vertex program");
                            directPosition=!records.ContainsKey(type);
                            if(directPosition&&RealWidth(type)!=4)throw Error("expected a homogeneous vertex output");
                            varying=type;
                            ReadVertex();
                            continue;
                        }
                        int width=type=="sampler2D"?0:RealWidth(type);
                        if(name!=pass.fragment){
                            DeclareSurface(name,width);
                            while(Take(","))DeclareSurface(Identifier(),width);
                            Require(";");continue;
                        }
                        if(cbuffer||!positionWritten||width!=4)throw Error("expected an RGBA fragment after the vertex program");
                        FragmentParameters();Require(":");
                        if(!Take("SV_Target"))Require("SV_Target0");
                        if(token!="{")throw Error("missing mesh fragment body");
                        Block();
                    }
                    if(!returned||token.Length!=0)throw Error("expected a single mesh fragment output");
                }

                void DeclareSurface(string name,int width)
                {
                    if(uniforms.ContainsKey(name)||name.StartsWith("unity_",StringComparison.Ordinal)||
                       name is "_Time" or "_SinTime" or "_CosTime" or "_WorldSpaceCameraPos" or "_ScreenParams" or "_ProjectionParams")
                        throw Error("duplicate or reserved mesh property");
                    if(uniforms.Count>=128)throw Error("mesh declaration limit");
                    uniforms.Add(name,width);
                }
                void ReadRecord()
                {
                    string label=Identifier();
                    if(records.Count>=4||records.ContainsKey(label))throw Error("mesh struct limit or duplicate");
                    var fields=new Dictionary<string,(string,int)>();
                    var semantics=new HashSet<string>();
                    Require("{");
                    while(!Take("}")){
                        if(Take("UNITY_VERTEX_INPUT_INSTANCE_ID")||Take("UNITY_VERTEX_OUTPUT_STEREO")){Take(";");continue;}
                        int width=RealWidth(Read());
                        string name=Identifier();Require(":");
                        var semantic=MeshSemantic(Identifier());Require(";");
                        if(!semantics.Add(semantic)||fields.ContainsKey(name)||fields.Count>=16)throw Error("duplicate or excessive vertex fields");
                        fields.Add(name,(semantic,width));
                    }
                    Require(";");records.Add(label,fields);
                }
                static string MeshSemantic(string semantic)=>semantic.ToUpperInvariant() switch {
                    "COLOR0"=>"COLOR","TEXCOORD"=>"TEXCOORD0","POSITION0"=>"POSITION",
                    var name=>name
                };
                // A parameter list is a second spelling for a struct of
                // semantic fields. Match shader stages by semantic, never
                // the source variable name or declaration order.
                Dictionary<string,(string semantic,int width)> Parameters(string firstType)
                {
                    string type=firstType;
                    var fields=new Dictionary<string,(string,int)>();
                    var semantics=new HashSet<string>();
                    while(true){
                        int width=RealWidth(type);
                        string name=Identifier();Require(":");
                        string semantic=MeshSemantic(Identifier());
                        if(!semantics.Add(semantic)||fields.ContainsKey(name)||fields.Count>=16)
                            throw Error("duplicate or excessive mesh parameters");
                        fields.Add(name,(semantic,width));
                        if(!Take(","))return fields;
                        Take("in");type=Identifier();
                    }
                }
                readonly Dictionary<string,(string semantic,int width)> pixelParameters=new();
                void FragmentParameters()
                {
                    Require("(");
                    if(Take(")"))return;
                    if(Take("void")){Require(")");return;}
                    Take("in");
                    if(!directPosition&&Take(varying))pixelIn=Identifier();
                    else{
                        foreach(var p in Parameters(Identifier())){
                            var (semantic,width)=p.Value;
                            if(semantic=="SV_POSITION"&&width==4)pixelParameters.Add(p.Key,p.Value);
                            else if(!directPosition&&records[varying].Values.Any(x=>x.semantic==semantic&&x.width>=width))
                                pixelParameters.Add(p.Key,p.Value);
                            else throw Error("missing vertex semantic for fragment input");
                        }
                    }
                    Require(")");
                }
                Expr PixelParameter((string semantic,int width) input)
                {
                    if(input.semantic=="SV_POSITION")throw Error("fragment screen position");
                    var key=records[varying].Single(x=>x.Value.semantic==input.semantic).Key;
                    if(!interpolated.TryGetValue(key,out var value)||value.width<input.width)
                        throw Error("fragment parameter has no matching varying");
                    return value.Cast(input.width);
                }
                void ReadVertex()
                {
                    Require("(");Take("in");attributes=Identifier();
                    if(Width(attributes)>0){
                        var fields=Parameters(attributes);
                        attributes="#parameters";
                        records.Add(attributes,fields);
                    }else vertexIn=Identifier();
                    Require(")");
                    if(directPosition){
                        Require(":");
                        if(MeshSemantic(Identifier())!="SV_POSITION")throw Error("expected a clip position semantic");
                    }
                    if(!records.ContainsKey(attributes)){
                        if(attributes is not ("appdata_base" or "appdata_full"))throw Error("mesh vertex input struct");
                        var fields=new Dictionary<string,(string,int)>{
                            ["vertex"]=("POSITION",4),["normal"]=("NORMAL",3),["texcoord"]=("TEXCOORD0",4)};
                        if(attributes=="appdata_full"){
                            fields.Add("texcoord1",("TEXCOORD1",4));fields.Add("color",("COLOR",4));
                        }
                        records.Add(attributes,fields);
                    }
                    if(!records[attributes].Values.Any(x=>x.semantic=="POSITION"))
                        throw Error("missing mesh position");
                    stage=stage.graph.vertex;
                    Require("{");
                    if(vertexIn!=null&&token=="UNITY_SETUP_INSTANCE_ID")InstanceSetup();
                    if(!directPosition){
                        Require(varying);vertexOut=Identifier();
                        if(Take("=")){Require("(");Require(varying);Require(")");Require("0");}
                        Require(";");
                        if(vertexIn==vertexOut||vertexIn==null&&records[attributes].ContainsKey(vertexOut))
                            throw Error("vertex input and output alias");
                        while(TakeSetup()){}
                    }
                    Block(false,true);
                    stage=stage.graph.fragment;
                    if(!positionWritten||!vertexFinished)throw Error("missing clip position");
                }
                void InstanceSetup()
                {
                    Require("UNITY_SETUP_INSTANCE_ID");Require("(");Require(vertexIn);Require(")");Take(";");
                }
                bool TakeSetup()
                {
                    if(token=="UNITY_SETUP_INSTANCE_ID"){InstanceSetup();return true;}
                    if(Take("UNITY_INITIALIZE_OUTPUT")||Take("ZERO_INITIALIZE")){
                        Require("(");Require(varying);Require(",");Require(vertexOut);Require(")");Take(";");return true;
                    }
                    if(Take("UNITY_INITIALIZE_VERTEX_OUTPUT_STEREO")){
                        Require("(");Require(vertexOut);Require(")");Take(";");return true;
                    }
                    if(Take("UNITY_TRANSFER_INSTANCE_ID")){
                        Require("(");Require(vertexIn);Require(",");Require(vertexOut);Require(")");Take(";");return true;
                    }
                    return false;
                }

                bool SurfaceAlias(string name)=>stage.vert?
                    name==vertexIn||name==vertexOut||vertexIn==null&&records[attributes].ContainsKey(name):
                    name==pixelIn||pixelParameters.ContainsKey(name);

                void WritePosition()
                {
                    if(positionWritten)throw Error("duplicate clip position");
                    bool multiply=Take("mul");
                    if(!multiply&&!Take("UnityObjectToClipPos")&&!Take("TransformObjectToHClip"))
                        throw Error("expected an object-space clip transformation");
                    Require("(");
                    Expr position;
                    if(multiply){
                        // A direction or a user-supplied w would be lost in
                        // the Lens world position output. Require a mesh point.
                        Require("UNITY_MATRIX_MVP");Require(",");
                        if(vertexIn!=null){Require(vertexIn);Require(".");}
                        if(!records[attributes].TryGetValue(Identifier(),out var input)||
                            input.semantic!="POSITION"||input.width!=4)throw Error("expected homogeneous mesh position");
                        position=stage.Position(0);
                    }else position=Value().Real();
                    Require(")");Require(";");
                    if(position.width<3)throw Error("invalid position dimension");
                    stage.graph.vertexOutputs.Add(("point","WorldPosition"));
                    stage.Emit("point = (system.getMatrixWorld() * vec4("+position.As(3)+" * vec3(1.0,1.0,-1.0),1.0)).xyz;");
                    positionWritten=true;
                }

                bool vertexFinished;
                void SurfaceReturn()
                {
                    if(nesting!=1||returned)throw Error("mesh programs require a final return");
                    if(stage.vert){
                        if(directPosition)WritePosition();
                        else{Require(vertexOut);Require(";");}
                        vertexFinished=true;
                    }else{
                        var result=Value().Real();Require(";");
                        if(result.width!=4&&result.width!=1)throw Error("expected an RGBA output");
                        stage.Emit("vec4 surface = "+result.As(4)+";");
                        returned=true;
                    }
                    if(token!="}")throw Error("statements after mesh return");
                }
                bool SurfaceStatement()
                {
                    if(!stage.vert){
                        if(!Take("UNITY_SETUP_STEREO_EYE_INDEX_POST_VERTEX")&&!Take("UNITY_SETUP_INSTANCE_ID"))return false;
                        if(nesting!=1)throw Error("conditional mesh setup");
                        Require("(");Require(pixelIn);Require(")");Take(";");return true;
                    }
                    if(directPosition||!Take(vertexOut))return false;
                    if(nesting!=1)throw Error("conditional vertex output");
                    Require(".");string name=Identifier();Require("=");
                    if(!records[varying].TryGetValue(name,out var field))throw Error("unknown vertex output");
                    if(field.semantic=="SV_POSITION"){
                        if(field.width!=4)throw Error("invalid clip assignment");
                        WritePosition();
                        return true;
                    }
                    if(interpolated.ContainsKey(name)||interpolated.Count>=8||
                       !Regex.IsMatch(field.semantic,"^(?:COLOR1?|TEXCOORD[0-7])$"))
                        throw Error("unsupported vertex varying");
                    var x=Value().Real();Require(";");
                    // Surface UV sets are two-dimensional. Preserve a narrowed
                    // field's available components so unsupported z/w reads
                    // fail explicitly rather than fabricating a component.
                    int size=x.width==1?field.width:Math.Min(x.width,field.width);
                    int index=stage.graph.varyings.Count;
                    stage.graph.varyings.Add(name);
                    var written=stage.Temp(x.Cast(size));
                    vertexFields.Add(name,written);
                    stage.Emit("psSend"+index+" = "+written.As(4)+";");
                    interpolated.Add(name,new Expr("psReceive"+index,4).Cast(size));
                    return true;
                }

                Expr MeshAttribute((string semantic,int width) field)
                {
                    switch(field.semantic){
                        case "POSITION":
                            if(field.width<3)throw Error("mesh position width");
                            var p=stage.Position(0);
                            return field.width==4?new Expr("vec4("+p+",1.0)",4):p;
                        case "NORMAL":return stage.Normal(0).Cast(field.width);
                        case "COLOR":
                            stage.graph.colors=true;
                            return new Expr("system.getSurfaceColor()",4).Cast(field.width);
                        case "TEXCOORD0":case "TEXCOORD1":
                            return stage.Uv(field.semantic=="TEXCOORD1"?1:0,Math.Min(field.width,2));
                        default:throw Error("unsupported mesh attribute "+field.semantic);
                    }
                }
                Expr SurfaceParam(string name)
                {
                    int width=uniforms[name];
                    if(width==0)throw Error("texture used as a numeric value");
                    if(name.EndsWith("_ST",StringComparison.Ordinal)&&width==4&&
                       uniforms.TryGetValue(name.Substring(0,name.Length-3),out int tex)&&tex==0)
                        return stage.Binding(name,"tiling",4,new JArray(1,1,0,0));
                    if(name.EndsWith("_TexelSize",StringComparison.Ordinal))throw Error("automatic texture size");
                    bool local=raster.properties.TryGetValue(name,out string kind);
                    if(!local)kind="value";
                    if(kind!="value"&&kind!="color"||kind=="color"&&width<3)throw Error("wrong mesh property type");
                    var v=stage.Binding(name,kind,kind=="color"?4:width,
                        width==1?new JValue(0):(JToken)new JArray(0,0,0,0),external:!local);
                    // Match Unity's conversion of inspector colors only.
                    if(kind=="color"&&stage.graph.linear){
                        stage.library.Add("decode");
                        v=new Expr("vec4(psLinear("+v+".rgb),"+v+".a)",4);
                    }
                    return v.Cast(width);
                }
                Expr SurfaceTexture(string op)
                {
                    Require("(");
                    if(op=="TRANSFORM_TEX"){
                        var coord=Value().Real();
                        Require(",");string map=Identifier();Require(")");
                        if(!uniforms.TryGetValue(map+"_ST",out int n)||n!=4||coord.width<2)
                            throw Error("texture transform needs scale and offset");
                        var st=SurfaceParam(map+"_ST");
                        return new Expr("("+coord.As(2)+" * "+st+".xy + "+st+".zw)",2);
                    }
                    if(stage.vert)throw Error("implicit vertex texture sample");
                    string key=Identifier();
                    if(screenTextures.Contains(key))throw Error("stereo screen texture sampling");
                    if(!uniforms.TryGetValue(key,out var w)||w!=0)throw Error("texture not declared");
                    Require(",");
                    if(op=="SAMPLE_TEXTURE2D"){
                        var sampler=Identifier();
                        if(!samplers.Contains(sampler)||sampler!="sampler"+key)throw Error("custom texture sampler");
                        Require(",");
                    }
                    var uv=Value().Real();Require(")");
                    if(uv.width<2)throw Error("invalid texture coordinate");
                    bool local=raster.properties.TryGetValue(key,out var kind);
                    if(local&&kind!="texture")throw Error("texture property type");
                    var tex=stage.Binding(key,"texture",0,external:!local);
                    return stage.Sample(tex,uv,null,0,false);
                }
                Expr SurfaceMatrix()
                {
                    bool inverse=Read()=="unity_WorldToObject";
                    Require(",");
                    var p=Value().Real();Require(")");
                    if(p.width!=4)throw Error("object matrix requires a homogeneous vector");
                    p=stage.Temp(p);
                    var translation=stage.Binding("position","position",3);
                    var offset="("+translation+" * "+p+".w)";
                    var v=inverse?new Expr("("+p+".xyz - "+offset+")",3):p.Cast(3);
                    var transformed=stage.Transform(v,inverse?2:0,inverse?0:2,1,false);
                    var xyz=inverse?transformed.code:"("+transformed+" + "+offset+")";
                    return new Expr("vec4("+xyz+","+p+".w)",4);
                }
                Expr SurfaceSpace(string word)
                {
                    bool inverse=word.StartsWith("TransformWorldTo",StringComparison.Ordinal)
                        ||word.StartsWith("UnityWorldTo",StringComparison.Ordinal);
                    int kind=word.EndsWith("Normal",StringComparison.Ordinal)?2:
                        word.EndsWith("Dir",StringComparison.Ordinal)?1:0;
                    bool cg=word.StartsWith("Unity",StringComparison.Ordinal);
                    Require("(");var v=Value().Real();
                    if(v.width<3)throw Error("expected a spatial vector");
                    bool normalize=kind!=0;
                    if(!cg&&kind!=0&&Take(",")){
                        if(Take("false")||Take("0"))normalize=false;
                        else if(!Take("true"))Require("1");
                    }
                    Require(")");
                    return stage.Temp(stage.Transform(v.Cast(3),inverse?2:0,inverse?0:2,kind,normalize));
                }
                Expr PriorVertexField()
                {
                    Require(".");
                    if(!vertexFields.TryGetValue(Identifier(),out var value))throw Error("vertex field has not been written");
                    return value;
                }
                bool MeshValue(string word,out Term result)
                {
                    result=default;
                    if(stage.vert&&vertexIn==null&&records[attributes].TryGetValue(word,out var direct))
                        result=MeshAttribute(direct);
                    else if(!stage.vert&&pixelParameters.TryGetValue(word,out var param))
                        result=PixelParameter(param);
                    else if(word==(stage.vert?vertexIn:pixelIn)){
                        if(stage.vert){
                            Require(".");
                            if(!records[attributes].TryGetValue(Identifier(),out var field))throw Error("missing vertex attribute");
                            result=MeshAttribute(field);
                        }
                        else{
                            Require(".");
                            if(!interpolated.TryGetValue(Identifier(),out var v))
                                throw Error("fragment input has no matching varying");
                            result=v;
                        }
                    }else if(word is "TRANSFORM_TEX" or "tex2D" or "SAMPLE_TEXTURE2D")result=SurfaceTexture(word);
                    else if(stage.vert&&word==vertexOut)result=PriorVertexField();
                    else if(word=="mul")result=Product();
                    else if(word is "TransformObjectToWorld" or "TransformWorldToObject" or
                        "TransformObjectToWorldDir" or "TransformWorldToObjectDir" or
                        "TransformObjectToWorldNormal" or "TransformWorldToObjectNormal" or
                        "UnityObjectToWorldDir" or "UnityWorldToObjectDir" or "UnityObjectToWorldNormal")result=SurfaceSpace(word);
                    else if(word=="_WorldSpaceCameraPos")result=stage.CameraPort(0);
                    else if(word=="GetCameraPositionWS"){
                        Require("(");Require(")");result=stage.CameraPort(0);
                    }
                    else if(word=="_Time"){
                        var time=stage.Binding("time","time",4);
                        result=new Expr("("+time+".x * vec4(0.05,1.0,2.0,3.0))",4);
                    }else if(uniforms.ContainsKey(word)&&!locals.ContainsKey(word))result=SurfaceParam(word);
                    else return false;
                    return true;
                }
            }
        }
    }
}
