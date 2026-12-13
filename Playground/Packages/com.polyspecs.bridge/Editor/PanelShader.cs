using System;
using System.Collections.Generic;
using System.Globalization;
using System.IO;
using System.Linq;
using System.Text;
using Newtonsoft.Json;
using Newtonsoft.Json.Linq;
using UnityEditor;
using UnityEngine;
using static PolySpecs.Editor.Format;

namespace PolySpecs.Editor
{
    // Translate the connected portion of a Unity 6 graph to a closed set of
    // math operations. The graph contributes only parsed numbers, edge IDs
    // and asset references. No user strings become shader identifiers, shader
    // text, paths in the Lens, or control flow in the generated program.
    internal sealed partial class PanelShader
    {
        sealed class Source
        {
            internal readonly Dictionary<string,JObject> objects=new Dictionary<string,JObject>();
            internal readonly Dictionary<string,JObject> edges=new Dictionary<string,JObject>();
            internal readonly List<JObject> nodes=new List<JObject>();
            static TextReader Open(string file)
            {
                var physical=FileUtil.GetPhysicalPath(file);
                if(!File.Exists(physical)||new FileInfo(physical).Length>8*1024*1024)
                    throw Gap("missing or oversized graph source");
                return File.OpenText(physical);
            }
            internal Source(string file,TextReader provided=null)
            {
                using var stream=provided??Open(file);
                using var json=new JsonTextReader(stream){SupportMultipleContent=true,MaxDepth=64,DateParseHandling=DateParseHandling.None};
                JObject graph=null;
                while(json.Read()){
                    if(json.TokenType==JsonToken.Comment)continue;
                    if(objects.Count>=16384)throw Gap("graph size");
                    var item=JObject.Load(json);
                    var id=(string)item["m_ObjectId"];
                    if(id==null||id.Length>64)throw Gap("graph serialization");
                    objects.Add(id,item);
                    if(Kind(item)=="GraphData")graph=item;
                }
                if(graph==null)throw Gap("legacy graph");
                foreach(var node in graph["m_Nodes"])nodes.Add(Follow(node));
                foreach(var edge in graph["m_Edges"]){
                    var input=edge["m_InputSlot"];
                    var key=Key((string)input["m_Node"]["m_Id"],(int)input["m_SlotId"]);
                    edges.Add(key,(JObject)edge["m_OutputSlot"]);
                }
            }
            internal JObject Follow(JToken obj)=>objects[(string)obj["m_Id"]];
            internal IEnumerable<JObject> Pins(JObject node)=>node["m_Slots"].Select(Follow);
            internal JObject Pin(JObject node,int slot)=>Pins(node).FirstOrDefault(s=>(int)s["m_Id"]==slot);
            internal JObject Edge(JObject node,int slot)=>edges.TryGetValue(Key((string)node["m_ObjectId"],slot),out var edge)?edge:null;
        }

        internal sealed class Input
        {
            internal string key,slot,kind;
            internal int width;
            internal Texture texture;
            internal JToken fallback;
            internal bool vertex,pixel;
            internal bool Sampler=>width==0;
            internal JArray Describe()=>new JArray(slot,key,kind,width);
        }
        internal readonly string id;
        internal readonly bool lit,batch,linear;
        internal readonly List<Input> inputs=new List<Input>();
        readonly Dictionary<string,Source> sources=new Dictionary<string,Source>();
        readonly Source root;
        readonly Stage fragment,vertex;
        internal bool UsesScene=>inputs.Any(i=>i.kind=="back");
        internal bool UsesNormals=>inputs.Any(i=>i.kind=="normal");
        internal bool UsesMasks=>inputs.Any(i=>i.kind=="mask");
        internal bool UsesLighting=>lit||inputs.Any(i=>i.kind=="light");
        internal string Vertex=>vertex.Code;
        internal string Pixel=>fragment.Code;
        internal string Glsl(bool vert)=>(vert?vertex:fragment).Helpers;
        internal JObject Describe()=>new JObject{{"parameters",new JArray(inputs.Select(i=>i.Describe()))},{"lit",lit}};
        internal static string Key(string id,int slot)=>id+":"+slot;
        internal static string Kind(JToken obj)
        {
            string name=(string)obj?["m_Type"]??"";
            name=name.Substring(name.LastIndexOf('.')+1);
            return name.EndsWith("Node",StringComparison.Ordinal)?name.Substring(0,name.Length-4):name;
        }
        static string Id(JObject node)=>(string)node["m_ObjectId"];
        internal static NotSupportedException Gap(string detail)=>new NotSupportedException(detail);
        internal static string Scalar(double value)
        {
            if(!double.IsFinite(value)||Math.Abs(value)>1e8)throw Gap("non-finite or out-of-range number");
            var s=value.ToString("G9",CultureInfo.InvariantCulture);
            return s.Contains(".")||s.Contains("E")?s:s+".0";
        }
        static string Type(int width)=>width==1?"float":"vec"+width;
        static int Dimension(string type)
        {
            if(type.StartsWith("Vector",StringComparison.Ordinal)&&type.Length>6&&type[6]>='1'&&type[6]<='4')return type[6]-'0';
            if(type.StartsWith("Color",StringComparison.Ordinal))return 4;
            if(type.StartsWith("Boolean",StringComparison.Ordinal))return 1;
            return type.StartsWith("Texture2D",StringComparison.Ordinal)?0:-1;
        }
        static string Referenced(JToken serialized,string reference)
        {
            if(serialized==null)return null;
            var obj=serialized.Type==JTokenType.String?JObject.Parse((string)serialized):serialized;
            var guid=(string)obj[reference]?["guid"];
            return Guid.TryParseExact(guid,"N",out _)?AssetDatabase.GUIDToAssetPath(guid):null;
        }
        Source Load(string file)
        {
            if(!sources.TryGetValue(file,out var result)){
                if(sources.Count>=32)throw Gap("more than 32 subgraphs");
                result=sources[file]=new Source(file);
            }
            return result;
        }
        internal PanelShader(string name,string file,bool colors,TextReader provided=null)
        {
            id=name;batch=colors;linear=QualitySettings.activeColorSpace==ColorSpace.Linear;
            root=provided==null?Load(file):new Source(file,provided);
            var targets=root.objects.Values.Select(Kind).Where(t=>t.EndsWith("SubTarget",StringComparison.Ordinal)).ToArray();
            lit=targets.Contains("UniversalSpriteLitSubTarget");
            if(!lit&&!targets.Any(t=>t=="UniversalSpriteCustomLitSubTarget"||t=="UniversalSpriteUnlitSubTarget"||t=="UniversalUnlitSubTarget"))
                throw Gap("unsupported lighting target");
            vertex=new Stage(this,true);
            fragment=new Stage(this,false);
            vertex.Build();fragment.Build();
            if(inputs.Count(i=>i.Sampler)>8||inputs.Count>40)throw Gap("material parameter limit");
        }
        internal void Finish(JArray styles)
        {
            fragment.Finish(styles);
            if(inputs.Count(i=>i.Sampler)>12)throw Gap("material texture limit");
        }
        internal static PanelShader Compile(string name,string file,bool colors)=>new PanelShader(name,file,colors);

        readonly struct Expr
        {
            internal readonly int width;
            internal readonly string code;
            internal readonly JObject gradient;
            internal Expr(string value,int size=1,JObject ramp=null){code=value;width=size;gradient=ramp;}
            internal string As(int size)
            {
                if(size==width)return code;
                if(width<1||size<1||size>4)throw Gap("incompatible port types");
                if(width>size)return "("+code+")."+"xyzw".Substring(0,size);
                if(width==1)return Type(size)+"("+code+")";
                return Type(size)+"("+code+string.Concat(Enumerable.Repeat(",0.0",size-width))+")";
            }
            internal Expr Cast(int size)=>new Expr(As(size),size);
            public override string ToString()=>code;
        }

        sealed class Context
        {
            internal Source source;
            internal Context parent;
            internal JObject owner;
            internal readonly Dictionary<string,Expr> registers=new Dictionary<string,Expr>();
            internal readonly Dictionary<string,Context> calls=new Dictionary<string,Context>();
        }

        sealed partial class Stage
        {
            readonly PanelShader graph;
            readonly bool vert;
            readonly StringBuilder body=new StringBuilder();
            readonly Context main;
            readonly HashSet<string> library=new HashSet<string>();
            int depth,serial;
            Expr rgb,alpha,mask,normal;
            bool tint;
            internal string Code=>body.ToString();
            internal Stage(PanelShader program,bool vertex)
            {
                graph=program;vert=vertex;
                main=new Context{source=program.root};
            }
            void Emit(string line)=>body.Append("                ").AppendLine(line);
            Expr Temp(Expr expression)
            {
                if(expression.width<=0)return expression;
                if(++serial>384)throw Gap("too many graph operations");
                var name=(vert?"vx":"px")+serial;
                Emit(Type(expression.width)+" "+name+" = "+expression.code+";");
                return new Expr(name,expression.width);
            }
            Expr Input(Context context,JObject node,int slot)
            {
                var pin=context.source.Pin(node,slot);
                if(pin==null)throw Gap(Kind(node)+" input "+slot);
                int width=Dimension(Kind(pin));
                var output=context.source.Edge(node,slot);
                if(output!=null){
                    var result=Visit(context,context.source.Follow(output["m_Node"]),(int)output["m_SlotId"]);
                    return width>=0&&width!=result.width?result.Cast(width):result;
                }
                var kind=Kind(pin);
                if(kind=="UVMaterialSlot")return new Expr("system.getSurfaceUVCoord0()",2);
                if(kind.StartsWith("Texture2D",StringComparison.Ordinal))
                    return ConstantTexture(pin["m_Texture"]??pin["m_DefaultTexture"]);
                if(kind=="PositionMaterialSlot")return Position((int?)pin["m_Space"]??0);
                if(kind=="GradientInputMaterialSlot")return new Expr("",-1,(JObject)pin["m_Gradient"]);
                return Literal(pin["m_Value"],Math.Max(1,width));
            }
            static Expr Literal(JToken value,int size)
            {
                if(value==null)return new Expr("0.0").Cast(size);
                if(value.Type==JTokenType.Boolean)return new Expr((bool)value?"1.0":"0.0").Cast(size);
                if(value.Type!=JTokenType.Object)return new Expr(Scalar((double)value)).Cast(size);
                string component(int i)=>Scalar((double?)value["xyzw"[i].ToString()]??(double?)value["rgba"[i].ToString()]??
                                             (double?)value["e0"+i]??0);
                return size==1?new Expr(component(0)):new Expr(Type(size)+"("+string.Join(",",Enumerable.Range(0,size).Select(component))+")",size);
            }
            Expr Visit(Context c,JObject node,int slot)
            {
                string key=Key(Id(node),slot);
                if(c.registers.TryGetValue(key,out var result))return result;
                if(++depth>96)throw Gap("cyclic or deeply nested graph");
                var expr=Operation(c,node,slot);
                depth--;
                return c.registers[key]=Temp(expr);
            }
            Expr Sub(Context c,JObject node,int slot)
            {
                string id=Id(node);
                if(!c.calls.TryGetValue(id,out var child)){
                    var file=Referenced(node["m_SerializedSubGraph"],"subGraph");
                    if(string.IsNullOrEmpty(file)||!file.EndsWith(".shadersubgraph",StringComparison.OrdinalIgnoreCase))
                        throw Gap("subgraph asset");
                    var source=graph.Load(file);
                    for(var p=c;p!=null;p=p.parent)if(p.source==source)throw Gap("recursive subgraph");
                    c.calls[id]=child=new Context{source=source,parent=c,owner=node};
                }
                var output=child.source.nodes.FirstOrDefault(n=>Kind(n)=="SubGraphOutput")??throw Gap("subgraph output");
                return Input(child,output,slot);
            }

            Expr Binding(string name,string kind,int width,JToken fallback=null,Texture texture=null)
            {
                var param=graph.inputs.FirstOrDefault(i=>i.key==name&&i.kind==kind);
                if(param==null){
                    param=new PanelShader.Input{key=name,kind=kind,width=width,fallback=fallback,texture=texture,
                        slot="psParam"+graph.inputs.Count};
                    graph.inputs.Add(param);
                }
                if(width!=param.width)throw Gap("material property type collision");
                if(vert)param.vertex=true;else param.pixel=true;
                return width==0?new Expr(param.slot+"Input",0):new Expr(param.slot+"Input",4).Cast(width);
            }
            Expr ConstantTexture(JToken value)
            {
                if(value==null)return new Expr("baseTexture",0);
                var path=Referenced(value["m_SerializedTexture"]??value,"texture");
                if(string.IsNullOrEmpty(path))return new Expr("baseTexture",0);
                var texture=AssetDatabase.LoadAssetAtPath<Texture2D>(path);
                if(!texture)throw Gap("texture asset");
                return Binding("image"+AssetDatabase.AssetPathToGUID(path),"constant",0,null,texture);
            }
            Expr Property(Context c,JObject node)
            {
                var property=c.source.Follow(node["m_Property"]);
                if(c.parent!=null){
                    var guid=(string)property["m_Guid"]?["m_GuidSerialized"];
                    var list=(JArray)c.owner["m_PropertyGuids"];
                    int i=list.ToList().FindIndex(o=>(string)o==guid);
                    if(i<0||i>=c.owner["m_PropertyIds"].Count())throw Gap("subgraph input");
                    return Input(c.parent,c.owner,(int)c.owner["m_PropertyIds"][i]);
                }
                var type=Kind(property);
                int size=Dimension(type);
                var key=(string)property["m_OverrideReferenceName"];
                if(string.IsNullOrEmpty(key))key=(string)property["m_DefaultReferenceName"];
                if(string.IsNullOrEmpty(key)||key.Length>256)throw Gap("property reference");
                if(size==0){
                    if(key=="_MainTex"||key=="_BaseMap")return new Expr("baseTexture",0);
                    string role=key=="_CameraSortingLayerTexture"?"back":key=="_MaskTex"?"mask":
                                key=="_NormalMap"||key=="_BumpMap"?"normal":"texture";
                    return Binding(key,role,0);
                }
                if(size<0)throw Gap(type);
                var val=property["m_Value"];
                if(size>1){
                    var a=new JArray();
                    for(int i=0;i<size;i++)a.Add((float?)val?["xyzw"[i].ToString()]??(float?)val?["rgba"[i].ToString()]??0);
                    val=a;
                }
                return Binding(key,type.StartsWith("Color",StringComparison.Ordinal)?"color":"value",size,val);
            }
            Expr Block(string name,Expr fallback)
            {
                var node=main.source.nodes.FirstOrDefault(n=>Kind(n)=="Block"&&(string)n["m_Name"]==name);
                if(node==null)return fallback;
                int id=(int)main.source.Pins(node).First()["m_Id"];
                return main.source.Edge(node,id)==null?fallback:Input(main,node,id);
            }
            bool Wired(string name)
            {
                var node=main.source.nodes.FirstOrDefault(n=>Kind(n)=="Block"&&(string)n["m_Name"]==name);
                return node!=null&&main.source.Pins(node).Any(pin=>main.source.Edge(node,(int)pin["m_Id"])!=null);
            }
            string ColorInput=>graph.batch?"(colorInput1 * system.getSurfaceColor())":"colorInput1";
            internal void Build()
            {
                if(vert){
                    if(Wired("VertexDescription.Normal")||Wired("VertexDescription.Tangent"))throw Gap("vertex normal or tangent changes");
                    if(!Wired("VertexDescription.Position"))return;
                    var p=Block("VertexDescription.Position",default);
                    Emit("point = (system.getMatrixWorld() * vec4("+p.As(3)+" * vec3(1.0,1.0,-1.0), 1.0)).xyz;");
                    return;
                }
                if(Wired("SurfaceDescription.SpriteColor")){
                    // Sprite graphs saved before the separate Alpha block.
                    var sprite=Block("SurfaceDescription.SpriteColor",default).Cast(4);
                    rgb=sprite.Cast(3);alpha=Swizzle(sprite,3);
                }else{
                    if(!Wired("SurfaceDescription.BaseColor")&&!Wired("SurfaceDescription.Emission"))throw Gap("unconnected base color");
                    rgb=Block("SurfaceDescription.BaseColor",new Expr("0.0")).Cast(3);
                    alpha=Block("SurfaceDescription.Alpha",new Expr("1.0")).Cast(1);
                }
                // Resolve connected normal nodes while graph compilation can
                // still fall back to the source material for this renderer.
                if(graph.lit){
                    mask=Block("SurfaceDescription.SpriteMask",new Expr("1.0")).Cast(4);
                    normal=Block("SurfaceDescription.NormalTS",new Expr("vec3(0.0,0.0,1.0)",3)).Cast(3);
                }
                if(Wired("SurfaceDescription.AlphaClipThreshold"))
                    Emit("if ("+alpha+" < "+Block("SurfaceDescription.AlphaClipThreshold",new Expr("0.0")).As(1)+") discard;");
                if(Wired("SurfaceDescription.Emission"))
                    rgb=Temp(new Expr(rgb+" + "+Block("SurfaceDescription.Emission",new Expr("0.0")).As(3),3));
                Emit("vec4 surface = vec4("+rgb+", "+alpha+");");
                if(!tint)Emit("surface *= "+ColorInput+";");
            }
            internal void Finish(JArray styles)
            {
                if(graph.lit&&styles!=null){
                    bool normals=styles.Any(s=>s.Count()>3&&(bool)s[3]);
                    if(normals)LightingCode.Normal(Emit,normal.code);
                    Emit("vec3 lighting = vec3(0.0);");
                    foreach(var row in styles){
                        int channel=(int)row[2],mode=(int)row[1];
                        var source=Light((int)row[0]);
                        string weight="";
                        if(channel>0){
                            string c=mask.code+"."+"rgba"[(channel-1)%4];
                            weight=channel>4?" * (1.0 - "+c+")":" * "+c;
                        }
                        string light="lobe"+row[0];
                        Emit("vec3 "+light+" = "+source+".sample(system.getScreenUVCoord()).rgb;");
                        if(row.Count()>3&&(bool)row[3]){
                            var d=Binding("direction"+row[0],"light",0);
                            LightingCode.Response(Emit,light,d.code,(int)row[0]);
                        }
                        Emit("lighting "+(mode==2?"-=":"+=")+" "+(mode==1?"surface.rgb * ":"")+light+" * 4.0"+weight+";");
                    }
                    Emit("surface.rgb = lighting;");
                }
                if(graph.linear){
                    Emit("vec3 radiance = max(surface.rgb, vec3(0.0));");
                    Emit("surface.rgb = mix(12.92 * radiance, 1.055 * pow(radiance, vec3(0.416666667)) - 0.055, step(vec3(0.0031308), radiance));");
                }
                Emit("result = surface;");
            }
            Expr Light(int index)
            {
                if(index<0||index>3)throw Gap("light buffer index");
                return Binding("lightBuffer"+index,"light",0);
            }
        }
    }
}
