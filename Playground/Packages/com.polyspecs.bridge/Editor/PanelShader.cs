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
            // Earlier single-record assets embed their nodes as serialized
            // strings. Delegate migration to the installed importer. Only use
            // the type of a known, already imported Shader Graph asset here.
            // A supplied reader (including migrated output) is always data.
            static string Upgrade(string file)
            {
                var importer=AssetImporter.GetAtPath(file);
                string name=importer?importer.GetType().FullName:null;
                bool sub=name=="UnityEditor.ShaderGraph.ShaderSubGraphImporter";
                if(!sub&&name!="UnityEditor.ShaderGraph.ShaderGraphImporter")
                    throw Gap("Shader Graph importer unavailable for legacy graph");
                var library=importer.GetType().Assembly;
                var data=library.GetType("UnityEditor.ShaderGraph.GraphData",true);
                var codec=library.GetType("UnityEditor.ShaderGraph.Serialization.MultiJson",true);
                var graph=Activator.CreateInstance(data);
                if(sub)data.GetProperty("isSubGraph").SetValue(graph,true);
                var property=data.GetProperty("messageManager");
                var messages=Activator.CreateInstance(property.PropertyType);
                property.SetValue(graph,messages);
                data.GetProperty("assetGuid").SetValue(graph,AssetDatabase.AssetPathToGUID(file));
                using(var source=Open(file)){
                    codec.GetMethod("Deserialize").MakeGenericMethod(data)
                        .Invoke(null,new object[]{graph,source.ReadToEnd(),null,false});
                }
                try{
                    data.GetMethod("OnEnable",System.Type.EmptyTypes).Invoke(graph,null);
                    data.GetMethod("ValidateGraph",System.Type.EmptyTypes).Invoke(graph,null);
                    var errors=property.PropertyType.GetMethod("HasSeverity");
                    if(errors!=null&&(bool)errors.Invoke(messages,new object[]{null,System.Type.Missing}))
                        throw Gap("Shader Graph validation failed after in-memory upgrade");
                    var text=(string)codec.GetMethod("Serialize").Invoke(null,new[]{graph});
                    if(string.IsNullOrEmpty(text)||Encoding.UTF8.GetByteCount(text)>8*1024*1024)
                        throw Gap("empty or oversized upgraded graph");
                    return text;
                }finally{
                    data.GetMethod("OnDisable",System.Type.EmptyTypes)?.Invoke(graph,null);
                }
            }
            static IEnumerable<JObject> Records(string file,TextReader provided)
            {
                using var stream=provided??Open(file);
                using var json=new JsonTextReader(stream){SupportMultipleContent=true,MaxDepth=64,DateParseHandling=DateParseHandling.None};
                bool first=true;
                while(json.Read()){
                    if(json.TokenType==JsonToken.Comment)continue;
                    var item=JObject.Load(json);
                    if(first&&provided==null&&item["m_ObjectId"]==null&&
                        item["m_SerializableNodes"] is JArray nodes&&item["m_SerializableEdges"] is JArray edges){
                        if(nodes.Count>16384||edges.Count>65536)throw Gap("legacy graph size");
                        while(json.Read())if(json.TokenType!=JsonToken.Comment)throw Gap("mixed graph serialization");
                        foreach(var entry in Records(file,new StringReader(Upgrade(file))))yield return entry;
                        yield break;
                    }
                    yield return item;
                    first=false;
                }
            }
            internal readonly JArray targets;
            internal Source(string file,TextReader provided=null)
            {
                JObject graph=null;
                foreach(var item in Records(file,provided)){
                    if(objects.Count>=16384)throw Gap("graph size");
                    var id=(string)item["m_ObjectId"];
                    if(id==null||id.Length>64)throw Gap("graph serialization");
                    objects.Add(id,item);
                    if(Kind(item)=="GraphData")graph=item;
                }
                if(graph==null)throw Gap("legacy graph");
                targets=graph["m_ActiveTargets"] as JArray;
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
            internal bool vertex,pixel,tiling,global;
            internal int defaultMap,filter=-1,wrap=-1;
            internal bool Sampler=>width==0;
            internal JArray Describe()
            {
                var row=new JArray(slot,key,kind,width);
                if(global&&kind=="keyword")row.Add(1);
                if(defaultMap!=0||filter>=0||wrap>=0)row.Add(defaultMap);
                if(filter>=0||wrap>=0){row.Add(filter);row.Add(wrap);}
                // The sampler default, filter and wrap fields occupy 4–6.
                if(global&&kind!="keyword"){
                    while(row.Count<7)row.Add(JValue.CreateNull());
                    row.Add(1);
                }
                return row;
            }
        }
        internal readonly string id;
        internal readonly bool lit,batch,linear,mesh,forward;
        internal bool tangent,colors,specular,transparent,clip,overrideSurface,axes,mainLight,sunRadiance,shadowSample,viewDirection;
        internal int blend,face=2,normalSpace,zwrite,ztest=4;
        internal bool preserve;
        internal readonly List<Input> inputs=new List<Input>();
        readonly Dictionary<string,Source> sources=new Dictionary<string,Source>();
        readonly Source root;
        readonly Stage fragment,vertex;
        internal bool UsesScene=>inputs.Any(i=>i.kind=="back");
        internal bool UsesOpaque=>inputs.Any(i=>i.kind=="opaque");
        internal bool UsesNormals=>!mesh&&inputs.Any(i=>i.kind=="normal");
        internal bool UsesMasks=>!mesh&&inputs.Any(i=>i.kind=="mask");
        internal bool UsesLighting=>lit||inputs.Any(i=>i.kind=="light");
        internal readonly List<(string slot,string port)> vertexOutputs=new List<(string,string)>();
        // Use generated identifiers only. User-facing interpolator names
        // are lookup keys, never part of a GLSL variable or graph port.
        internal readonly List<string> varyings=new List<string>();
        internal int vertexChannels,pixelChannels,flatChannels;
        internal string Vertex=>vertex.Code;
        internal string Pixel=>fragment.Code;
        internal string Glsl(bool vert)=>(vert?vertex:fragment).Helpers;
        internal JObject Describe()
        {
            var info=new JObject{{"parameters",new JArray(inputs.Where(i=>i.kind!="forward").Select(i=>i.Describe()))},{"lit",lit}};
            if(UsesOpaque)info["opaque"]=true;
            if(toolkit)info["toolkit"]=true;
            if((vertexChannels|pixelChannels)!=0)info["panelUV"]=vertexChannels|pixelChannels;
            if(mesh){
                info["mesh"]=true;info["forward"]=forward;
                if(colors)info["colors"]=true;
                if(indirect)info["indirect"]=true;
            }
            if(tangent)info["tangent"]=true;
            if(axes&&!forward)info["axes"]=true;
            if(viewDirection&&!forward)info["viewDirection"]=true;
            if(mainLight)info["mainLight"]=true;
            if(sunRadiance)info["sunRadiance"]=true;
            return info;
        }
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
        // Shader Graph's RGB slots use the color picker, unlike Vector3
        // inputs with the same serialized x, y, z fields. The picker stores
        // ordinary colors as sRGB. HDR RGB slots already contain the shader
        // value. A versioned HDR Color node, by contrast, stores linear RGB.
        internal static double ColorChannel(double channel,bool linear,bool hdr=false,bool colorNode=false)
        {
            if(hdr){
                if(linear||!colorNode)return channel;
                return channel<=.0031308?12.92*channel:1.055*Math.Pow(channel,1.0/2.4)-.055;
            }
            if(!linear)return channel;
            return channel<=.04045?channel/12.92:Math.Pow((channel+.055)/1.055,2.4);
        }
        static string Type(int width)=>width==1?"float":"vec"+width;
        static int Dimension(string type)
        {
            if(type.StartsWith("Vector",StringComparison.Ordinal)&&type.Length>6&&type[6]>='1'&&type[6]<='4')return type[6]-'0';
            if(type=="ColorRGBMaterialSlot")return 3;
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
        static JObject Universal(Source source)
        {
            // Shader Graph can keep inactive pipelines and subtargets on
            // disk. Follow the selected graph, including after a URP change.
            if(source.targets!=null)
                return source.targets.Select(source.Follow).FirstOrDefault(o=>Kind(o)=="UniversalTarget");
            return source.objects.Values.FirstOrDefault(o=>Kind(o)=="UniversalTarget");
        }

        static string ActiveModel(Source source)
        {
            var active=Universal(source);
            if(active?["m_ActiveSubTarget"]!=null)return Kind(source.Follow(active["m_ActiveSubTarget"]));
            if(source.targets!=null||active!=null)throw Gap("missing active universal target");
            // Older graphs carried the model directly. Accept an unambiguous
            // entry only, so a stale model cannot silently change lighting.
            var models=source.objects.Values.Select(Kind)
                .Where(t=>t.EndsWith("SubTarget",StringComparison.Ordinal)).Distinct().Take(2).ToArray();
            if(models.Length!=1)throw Gap("missing or ambiguous lighting target");
            return models[0];
        }

        internal static bool SpriteTarget(string file,TextReader provided=null)
        {
            var model=ActiveModel(new Source(file,provided));
            return model is "UniversalUISubTarget" or "UniversalCanvasSubTarget" or "UniversalSpriteLitSubTarget" or "UniversalSpriteCustomLitSubTarget" or "UniversalSpriteUnlitSubTarget";
        }

        Source Load(string file)
        {
            if(!sources.TryGetValue(file,out var result)){
                if(sources.Count>=32)throw Gap("more than 32 subgraphs");
                result=sources[file]=new Source(file);
            }
            return result;
        }
        readonly bool canvas,disableTint,canvasClip;
        internal readonly bool toolkit,automaticOpacity;
        internal bool customInk;
        internal PanelShader(string name,string file,bool colors,TextReader provided=null,bool mesh=false)
            :this(name,file,colors,provided,mesh,QualitySettings.activeColorSpace) {}
        internal PanelShader(string name,string file,bool colors,TextReader provided,bool mesh,ColorSpace colorSpace)
        {
            id=name;batch=colors;linear=colorSpace==ColorSpace.Linear;
            root=provided==null?Load(file):new Source(file,provided);
            this.mesh=mesh;
            string target=mesh?null:ActiveModel(root);
            lit=target=="UniversalSpriteLitSubTarget";
            canvas=target=="UniversalCanvasSubTarget";
            toolkit=target=="UniversalUISubTarget";
            if(toolkit){
                var config=root.objects.Values.FirstOrDefault(o=>Kind(o)=="UIData");
                automaticOpacity=(bool?)config?["m_AutomaticOpacity"]??true;
            }
            if(canvas){
                var config=root.objects.Values.FirstOrDefault(o=>Kind(o)=="CanvasData");
                disableTint=(bool?)config?["m_DisableTint"]??false;
                canvasClip=(bool?)config?["m_AlphaClip"]??false;
            }
            if(mesh){
                forward=ConfigureMesh();
            }else if(!canvas&&!toolkit&&!lit&&target is not ("UniversalSpriteCustomLitSubTarget" or "UniversalSpriteUnlitSubTarget" or "UniversalUnlitSubTarget"))
                throw Gap("unsupported lighting target");
            vertex=new Stage(this,true);
            fragment=new Stage(this,false);
            vertex.Build();fragment.Build();
            if(inputs.Count(i=>i.Sampler)>(mesh?12:8)||inputs.Count>(mesh?64:40))throw Gap("material parameter limit");
        }
        internal void Finish(JArray styles,int lights=0,bool fog=false,bool probes=false,bool baked=false,int cookies=0,bool fixedExposure=false)
        {
            if(mesh)fragment.FinishMesh(lights,fog,probes,baked,cookies,fixedExposure);
            else fragment.Finish(styles);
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
            // Inputs and outputs on the graph boundary are values. Reusing an
            // existing register avoids copying each value through every
            // level of a nested subgraph. Inline functions still get fresh
            // writable locals through Temp for every call site.
            readonly Dictionary<(int,string),Expr> shared=new Dictionary<(int,string),Expr>();
            readonly HashSet<string> temporaries=new HashSet<string>();
            int operations;
            Expr Result(Expr value)
            {
                if(value.width<=0||temporaries.Contains(value.code))return value;
                if(vert)return Temp(value);
                var key=(value.width,value.code);
                if(!shared.TryGetValue(key,out var result))shared.Add(key,result=Temp(value));
                return result;
            }
            Expr Temp(Expr expression)=>expression.width<=0?expression:Declare(expression,Type(expression.width));
            Expr Declare(Expr expression,string type)
            {
                if(++serial>384)throw Gap("too many graph operations");
                var name=(vert?"vx":"px")+serial;
                temporaries.Add(name);
                Emit(type+" "+name+" = "+expression.code+";");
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
                if(kind=="UVMaterialSlot")return Uv((int?)pin["m_Channel"]??0,2);
                if(kind.StartsWith("Texture2D",StringComparison.Ordinal))
                    return ConstantTexture(pin["m_Texture"]??pin["m_DefaultTexture"]);
                if(kind=="PositionMaterialSlot")return Position((int?)pin["m_Space"]??0);
                if(kind=="NormalMaterialSlot")return Normal((int?)pin["m_Space"]??0);
                if(kind=="TangentMaterialSlot")return Tangent((int?)pin["m_Space"]??0,false);
                if(kind=="BitangentMaterialSlot")return Tangent((int?)pin["m_Space"]??0,true);
                if(kind=="ViewDirectionMaterialSlot")return View((int?)pin["m_Space"]??2);
                if(kind=="GradientInputMaterialSlot")return new Expr("",-1,pin["m_Gradient"] as JObject??pin["m_Value"] as JObject);
                // An unwired dynamic slot still owns a whole vector of
                // defaults. Resolve its dimension from connected numeric
                // peers before reading it. Broadcasting the first channel
                // loses independently authored values (notably alpha).
                if(kind=="DynamicVectorMaterialSlot"||kind=="DynamicValueMaterialSlot"){
                    int channels=0;
                    foreach(var other in context.source.Pins(node)){
                        if(Kind(other)!=kind||other==pin)continue;
                        var edge=context.source.Edge(node,(int)other["m_Id"]);
                        if(edge==null)continue;
                        var value=Visit(context,context.source.Follow(edge["m_Node"]),(int)edge["m_SlotId"]);
                        if(value.width<1)throw Gap("nonnumeric dynamic input");
                        if(value.width>1)channels=channels==0?value.width:Math.Min(channels,value.width);
                    }
                    width=channels;
                }
                return SlotValue(pin,Math.Max(1,width));
            }
            Expr SlotValue(JObject pin,int width)
            {
                var kind=Kind(pin);
                bool rgb=kind=="ColorRGBMaterialSlot";
                bool color=rgb||kind=="ColorRGBAMaterialSlot";
                return Literal(pin["m_Value"],width,color?graph.linear:(bool?)null,
                    rgb&&(int?)pin["m_ColorMode"]==1);
            }
            Expr ColorConstant(JObject node)
            {
                var item=node["m_Color"] as JObject;
                bool hdr=(int?)node["m_SGVersion"]>=1&&(int?)item?["mode"]==1;
                return Literal(item?["color"]??item??node["m_Value"],4,graph.linear,hdr,true);
            }
            static Expr Literal(JToken value,int size,bool? linear=null,bool hdr=false,bool colorNode=false)
            {
                if(value==null)return new Expr("0.0").Cast(size);
                if(value.Type==JTokenType.Boolean)return new Expr((bool)value?"1.0":"0.0").Cast(size);
                if(value.Type!=JTokenType.Object)return new Expr(Scalar((double)value)).Cast(size);
                string component(int i)
                {
                    double channel=(double?)value["xyzw"[i].ToString()]??(double?)value["rgba"[i].ToString()]??
                                   (double?)value["e0"+i]??0;
                    if(i<3&&linear.HasValue)channel=ColorChannel(channel,linear.Value,hdr,colorNode);
                    return Scalar(channel);
                }
                return size==1?new Expr(component(0)):new Expr(Type(size)+"("+string.Join(",",Enumerable.Range(0,size).Select(component))+")",size);
            }
            Expr Visit(Context c,JObject node,int slot)
            {
                string key=Key(Id(node),slot);
                if(c.registers.TryGetValue(key,out var result))return result;
                if(++depth>96)throw Gap("cyclic or deeply nested graph");
                if(++operations>8192)throw Gap("expanded graph size");
                var expr=Operation(c,node,slot);
                depth--;
                return c.registers[key]=Result(expr);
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

            Expr Binding(string name,string kind,int width,JToken fallback=null,Texture texture=null,bool external=false)
            {
                var param=graph.inputs.FirstOrDefault(i=>i.key==name&&i.kind==kind);
                if(param==null){
                    param=new PanelShader.Input{key=name,kind=kind,width=width,fallback=fallback,texture=texture,
                        slot="psParam"+graph.inputs.Count};
                    graph.inputs.Add(param);
                }
                if(width!=param.width)throw Gap("material property type collision");
                if(external)param.global=true;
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
            // The importer preserves a slot's value when its GUID is
            // unchanged. On a replacement GUID only connections migrate by
            // shader reference name. New unconnected slots use the child's defaults.
            static JObject SubgraphEdge(Context c,JObject property,out int? saved)
            {
                saved=null;
                var guid=(string)property["m_Guid"]?["m_GuidSerialized"];
                var ids=c.owner["m_PropertyIds"] as JArray;
                var names=c.owner["m_PropertyGuids"] as JArray;
                if(string.IsNullOrEmpty(guid)||ids==null||names==null||ids.Count!=names.Count)
                    throw Gap("subgraph input mapping");
                var source=c.parent.source;
                int index=names.ToList().FindIndex(k=>(string)k==guid);
                if(index>=0){
                    int slot=(int)ids[index];
                    if(source.Pin(c.owner,slot)!=null)saved=slot;
                    var edge=source.Edge(c.owner,slot);
                    if(edge!=null)return edge;
                }
                var key=(string)property["m_OverrideReferenceName"];
                if(string.IsNullOrEmpty(key))key=(string)property["m_DefaultReferenceName"];
                if(string.IsNullOrEmpty(key))return null;
                var current=saved;
                var old=source.Pins(c.owner).FirstOrDefault(s=>(int?)s["m_SlotType"]==0&&
                    (string)s["m_ShaderOutputName"]==key&&(int)s["m_Id"]!=current);
                return old==null?null:source.Edge(c.owner,(int)old["m_Id"]);
            }
            Expr SubgraphValue(Context c,JObject property)
            {
                var edge=SubgraphEdge(c,property,out int? saved);
                var kind=Kind(property);
                int n=Dimension(kind);
                if(edge!=null){
                    var parent=c.parent;
                    var value=Visit(parent,parent.source.Follow(edge["m_Node"]),(int)edge["m_SlotId"]);
                    return n>=0&&value.width!=n?value.Cast(n):value;
                }
                if(saved.HasValue){
                    var pin=c.parent.source.Pin(c.owner,saved.Value);
                    if(n<0||Dimension(Kind(pin))==n)return Input(c.parent,c.owner,saved.Value);
                }
                if(kind=="GradientShaderProperty")return new Expr("",-1,property);
                if(n==0)return ConstantTexture(property["m_Value"]);
                if(n<1||property["m_Value"]==null)throw Gap("missing subgraph default for "+kind);
                return Literal(property["m_Value"],n);
            }
            Expr Property(Context c,JObject node)
            {
                var property=c.source.Follow(node["m_Property"]);
                // Shader Graph promotes selected subgraph inputs into
                // the final material. These have no port on the caller.
                if(c.parent!=null&&string.IsNullOrEmpty((string)property["promotedFromAssetID"]))
                    return SubgraphValue(c,property);
                var type=Kind(property);
                if(type=="GradientShaderProperty")return new Expr("",-1,property["m_Value"] as JObject??property);
                int size=Dimension(type);
                var key=(string)property["m_OverrideReferenceName"];
                if(string.IsNullOrEmpty(key))key=(string)property["m_DefaultReferenceName"];
                if(string.IsNullOrEmpty(key)||key.Length>256)throw Gap("property reference");
                bool external=(bool?)property["overrideHLSLDeclaration"]==true
                    ?(int?)property["hlslDeclarationOverride"]==1
                    :(bool?)property["m_GeneratePropertyBlock"]==false;
                if(size==0){
                    if(graph.mesh){
                        int mode=(int?)property["m_DefaultType"]??0;
                        var tex=Binding(key,mode==3?"normal":"texture",0,external:external);
                        var p=graph.inputs.First(i=>i.key==key&&i.Sampler);
                        p.defaultMap=mode;
                        p.tiling=(bool?)property["useTilingAndOffset"]??false;
                        return tex;
                    }
                    if(key=="_MainTex"||key=="_BaseMap")return new Expr("baseTexture",0);
                    string role=key=="_CameraSortingLayerTexture"?"back":key=="_MaskTex"?"mask":
                                key=="_NormalMap"||key=="_BumpMap"?"normal":"texture";
                    return Binding(key,role,0,external:external);
                }
                if(size<0)throw Gap(type);
                var val=property["m_Value"];
                if(size>1){
                    var a=new JArray();
                    for(int i=0;i<size;i++)a.Add((float?)val?["xyzw"[i].ToString()]??(float?)val?["rgba"[i].ToString()]??0);
                    val=a;
                }
                bool color=type.StartsWith("Color",StringComparison.Ordinal);
                var value=Binding(key,color?"color":"value",size,val,external:external);
                if((graph.mesh||graph.toolkit)&&graph.linear&&color&&(int?)property["m_ColorMode"]!=1){
                    library.Add("decode");
                    return new Expr("vec4(psLinear("+value+".rgb),"+value+".a)",4);
                }
                return value;
            }
            Expr Interpolator(JObject node,int port)
            {
                if(vert||port!=0)throw Gap("custom interpolation outside a fragment");
                var name=(string)node["customBlockNodeName"];
                int width=(int?)node["serializedType"]??0;
                if(string.IsNullOrEmpty(name)||width<1||width>4)throw Gap("custom interpolator descriptor");
                return graph.vertex.Varying(name,width);
            }
            Expr Varying(string name,int width)
            {
                int index=graph.varyings.IndexOf(name);
                string descriptor="VertexDescription."+name+"#"+width+"#";
                var block=main.source.nodes.FirstOrDefault(b=>Kind(b)=="Block"&&
                    (string)b["m_Name"]=="VertexDescription.CustomInterpolator"&&
                    ((string)b["m_SerializedDescriptor"]??"").StartsWith(descriptor,StringComparison.Ordinal));
                if(block==null)throw Gap("missing custom interpolator block");
                var mode=((string)block["m_SerializedDescriptor"]).Substring(descriptor.Length);
                if(mode!=""&&mode!="linear"&&mode!="nointerpolation")throw Gap("custom interpolation qualifier");
                if(index<0){
                    if(graph.varyings.Count>=8)throw Gap("custom interpolator limit");
                    var pin=main.source.Pins(block).FirstOrDefault();
                    if(pin==null||Dimension(Kind(pin))!=width)throw Gap("invalid custom interpolator slot");
                    var value=Input(main,block,(int)pin["m_Id"]);
                    index=graph.varyings.Count;
                    graph.varyings.Add(name);
                    if(mode=="nointerpolation")graph.flatChannels|=1<<index;
                    Emit("psSend"+index+" = "+value.Cast(width).As(4)+";");
                }
                return new Expr("psReceive"+index,4).Cast(width);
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
                    if(Wired("VertexDescription.Position")){
                        var p=Block("VertexDescription.Position",default);
                        graph.vertexOutputs.Add(("point","WorldPosition"));
                        var obj=graph.toolkit?"(("+p.As(3)+" - vec3("+PanelRow()+".zw*0.5,0.0)) * vec3(1.0,-1.0,-1.0))":
                            p.As(3)+" * vec3(1.0,1.0,-1.0)";
                        Emit("point = (system.getMatrixWorld() * vec4("+obj+", 1.0)).xyz;");
                    }
                    if(Wired("VertexDescription.Normal")){
                        var n=Block("VertexDescription.Normal",default);
                        graph.vertexOutputs.Add(("meshNormal","WorldNormal"));
                        // Left multiplication by the inverse is the inverse
                        // transpose, including nonuniform object scale.
                        Emit("meshNormal = normalize((vec4("+n.As(3)+" * vec3(1.0,1.0,-1.0),0.0) * system.getMatrixWorldInverse()).xyz);");
                    }
                    if(Wired("VertexDescription.Tangent")){
                        var t=Block("VertexDescription.Tangent",default);
                        graph.tangent=true;
                        graph.vertexOutputs.Add(("meshTangent","WorldTangent"));
                        Emit("meshTangent = normalize((system.getMatrixWorld() * vec4("+t.As(3)+" * vec3(1.0,1.0,-1.0),0.0)).xyz);");
                    }
                    return;
                }
                if(graph.mesh){BuildMesh();return;}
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
                if(graph.canvas?graph.canvasClip:Wired("SurfaceDescription.AlphaClipThreshold"))
                    Emit("if ("+alpha+" < "+Block("SurfaceDescription.AlphaClipThreshold",new Expr("0.0")).As(1)+") discard;");
                if(Wired("SurfaceDescription.Emission"))
                    rgb=Temp(new Expr(rgb+" + "+Block("SurfaceDescription.Emission",new Expr("0.0")).As(3),3));
                Emit("vec4 surface = vec4("+rgb+", "+alpha+");");
                // URP Canvas applies vertex tint after evaluating the graph,
                // even if a node has also read the vertex color explicitly.
                if(graph.toolkit){
                    if(graph.automaticOpacity)Emit("surface.a *= "+PanelRow()+".y;");
                }else if(graph.canvas?!graph.disableTint:!tint)Emit("surface *= "+ColorInput+";");
            }
            internal void Finish(JArray styles)
            {
                // Both unlit mesh and panel variants can read normals, the
                // camera or the main light. Forward-lit passes bind their
                // own basis in ShadeForward.
                if(graph.axes){
                    Uniform("axisX",4);Uniform("axisY",4);Uniform("axisZ",4);
                    if(graph.viewDirection)Uniform("viewAxis",4);
                }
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
                // The UI Toolkit pass blends SrcAlpha for RGB and One
                // for alpha. Premultiply once in shader so source-over can
                // use One for both channels on the Lens render target.
                if(graph.toolkit)Emit("surface.rgb *= surface.a;");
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
