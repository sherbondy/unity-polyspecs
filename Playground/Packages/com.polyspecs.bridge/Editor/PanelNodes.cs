using System;
using System.Linq;
using Newtonsoft.Json.Linq;

namespace PolySpecs.Editor
{
    internal sealed partial class PanelShader
    {
        internal static double FixedThreshold(double start,double end)=>start+Math.Max(0,end-start)*.01;

        sealed partial class Stage
        {
            static int Resolve(params Expr[] terms)
            {
                if(terms.Any(t=>t.width<1))throw Gap("texture or gradient used as a number");
                return terms.Where(t=>t.width>1).Select(t=>t.width).DefaultIfEmpty(1).Min();
            }
            static Expr Swizzle(Expr a,int slot)=>slot>=a.width?new Expr("0.0"):a.width==1?a:new Expr("("+a+")."+"xyzw"[slot]);
            // A subgraph's connection and dropdown options are constants
            // of the call site. Only the chosen path contributes samplers
            // and properties to this shader variant.
            Expr Connected(Context c,JObject node)
            {
                if(c.parent==null)throw Gap("connection test outside a subgraph");
                var pin=c.source.Edge(node,0);
                if(pin==null)return Input(c,node,2);
                var input=c.source.Follow(pin["m_Node"]);
                if(Kind(input)!="Property")throw Gap("connection test needs a subgraph property");
                var property=c.source.Follow(input["m_Property"]);
                bool linked=SubgraphEdge(c,property,out _)!=null;
                return Input(c,node,linked?1:2);
            }
            Expr Dropdown(Context c,JObject node)
            {
                var menu=c.source.Follow(node["m_Dropdown"]);
                var names=c.owner?["m_Dropdowns"] as JArray;
                var selected=c.owner?["m_DropdownSelectedEntries"] as JArray;
                var key=(string)menu["m_OverrideReferenceName"];
                if(string.IsNullOrEmpty(key))key=(string)menu["m_DefaultReferenceName"];
                var entries=menu["m_Entries"] as JArray;
                if(entries==null)throw Gap("dropdown choices");
                int choice=(int?)menu["m_Value"]??0;
                int index=names?.ToList().FindIndex(k=>(string)k==key)??-1;
                if(index>=0){
                    if(selected==null||index>=selected.Count)throw Gap("dropdown selection");
                    choice=entries.ToList().FindIndex(k=>(string)k["displayName"]==(string)selected[index]);
                }
                if(choice<0||choice>=entries.Count||entries[choice]["id"]==null)throw Gap("unknown dropdown entry");
                return Input(c,node,(int)entries[choice]["id"]);
            }
            Expr PanelRow()=>Binding("uiRender","uiRender",4);
            Expr ElementInk()
            {
                var color=Binding("uiColor","uiColor",4);
                var streamed=Binding("uiStream","uiStream",1);
                var value=Result(new Expr("("+streamed+" > 0.5 ? system.getSurfaceColor() : "+color+")",4));
                if(!graph.linear)return value;
                library.Add("decode");
                return new Expr("vec4(psLinear("+value+".rgb),"+value+".a)",4);
            }
            Expr ElementTexture(Expr uv,Expr tintColor)
            {
                var texel=Sample(new Expr("baseTexture",0),uv,null,0,false);
                return new Expr("("+texel+" * "+tintColor.As(4)+")",4);
            }
            Expr ElementNode(Context c,JObject node,int port,string kind)
            {
                if(!graph.toolkit||vert)throw Gap(kind+" requires a UI Toolkit fragment");
                Expr At(int id,Func<Expr> fallback)=>c.source.Edge(node,id)==null?fallback():Input(c,node,id);
                Expr UV()=>Uv(0,2);
                switch(kind){
                    case "DefaultSolid":return new Expr("("+PanelRow()+".x < 0.5 ? "+ElementInk()+" : vec4(1.0))",4);
                    case "DefaultTexture":return new Expr("("+PanelRow()+".x > 0.5 ? "+ElementTexture(At(0,UV),At(1,ElementInk))+" : vec4(1.0))",4);
                    case "SampleElementTexture":{
                        int index=port>=2004?port-2000:port-10;
                        if(index<0||index>=32||index>3&&port<2004)throw Gap("element texture port");
                        int uv=index<4?index:index+1000;
                        if(c.source.Edge(node,5)!=null||(int?)node["m_MipSamplingMode"]>0&&
                            (c.source.Edge(node,4)!=null||(double?)c.source.Pin(node,4)?["m_Value"]!=0))
                            throw Gap("element texture sampling mode");
                        return Sample(new Expr("baseTexture",0),At(uv,UV),null,0,false);
                    }
                    case "RenderType":{
                        if(port<0||port>4)throw Gap("UI render type");
                        if(port>=2)throw Gap("custom text or vector gradient branch");
                        var texture=PanelRow()+".x";
                        return new Expr(port==1?texture:"(1.0 - "+texture+")");
                    }
                    case "RenderTypeBranch":{
                        if(port!=5&&port!=6)throw Gap("UI render branch output");
                        if(c.source.Edge(node,2)!=null||c.source.Edge(node,3)!=null||c.source.Edge(node,4)!=null)
                            graph.customInk=true;
                        string key=Key(Id(node),-994);
                        if(!c.registers.TryGetValue(key,out var result)){
                            var solid=At(0,ElementInk);
                            var image=At(1,()=>ElementTexture(UV(),ElementInk()));
                            result=Temp(new Expr("("+PanelRow()+".x > 0.5 ? "+image.As(4)+" : "+solid.As(4)+")",4));
                            c.registers[key]=result;
                        }
                        return port==5?result.Cast(3):Swizzle(result,3);
                    }
                    default:throw Gap("UI render mode "+kind);
                }
            }
            static Expr RoundEven(Expr input)
            {
                string Component(int i){
                    string x=input.width==1?input.code:Swizzle(input,i).code;
                    string f="floor("+x+")",r="fract("+x+")";
                    // HLSL resolves midpoint ties to the even integer.
                    return "("+f+" + ("+r+" == 0.5 ? mod("+f+", 2.0) : step(0.5,"+r+")))";
                }
                return input.width==1?new Expr(Component(0)):
                    new Expr(Type(input.width)+"("+string.Join(",",Enumerable.Range(0,input.width).Select(Component))+")",input.width);
            }
            Expr Operation(Context context,JObject node,int port)
            {
                string kind=Kind(node);
                Expr At(int i)=>Input(context,node,i);
                Expr Unary(string f){var a=At(0);return new Expr(f+"("+a+")",a.width);}
                Expr Binary(string op,bool function=false)
                {
                    var a=At(0);var b=At(1);
                    int n=Resolve(a,b);
                    return new Expr(function?op+"("+a.As(n)+","+b.As(n)+")":"("+a.As(n)+" "+op+" "+b.As(n)+")",n);
                }
                Expr Ternary(string fun)
                {
                    var a=At(0);var b=At(1);var c=At(2);int n=Resolve(a,b,c);
                    return new Expr(fun+"("+a.As(n)+","+b.As(n)+","+c.As(n)+")",n);
                }
                switch(kind){
                    case "Property":return Property(context,node);
                    case "BranchOnInputConnection":return Connected(context,node);
                    case "Dropdown":return Dropdown(context,node);
                    case "DefaultSolid":case "DefaultTexture":case "SampleElementTexture":
                    case "RenderType":case "RenderTypeBranch":
                        return ElementNode(context,node,port,kind);
                    case "Screen":
                        if(port!=0&&port!=1)throw Gap("screen dimensions");
                        return Swizzle(Binding("screenSize","screenSize",2),port);
                    case "DDX":case "DDY":case "DDXY":
                        if(vert)throw Gap("derivatives in the vertex stage");
                        return Unary(kind=="DDX"?"dFdx":kind=="DDY"?"dFdy":"fwidth");
                    case "Flip":{
                        var bits=new[]{"m_RedChannel","m_GreenChannel","m_BlueChannel","m_AlphaChannel"};
                        var value=At(0);
                        var signs=bits.Select(k=>(bool?)node[k]==true?"-1.0":"1.0");
                        var factor=new Expr("vec4("+string.Join(",",signs)+")",4);
                        return new Expr("("+value+" * "+factor.As(value.width)+")",value.width);
                    }
                    case "Camera":return CameraPort(port);
                    case "Contrast":case "Saturation":case "Hue":case "WhiteBalance":
                    case "ChannelMixer":case "InvertColors":case "ReplaceColor":
                        return Adjust(context,node,kind);
                    case "Object":return ObjectInfo(port);
                    case "BakedGI":return Irradiance(context,node);
                    case "Ellipse":case "Polygon":case "Rectangle":case "RoundedRectangle":return Shape(context,node,kind);
                    case "Keyword":return Keyword(context,node);
                    case "CustomFunction":return Inline(context,node,port);
                    case "Swizzle":return ChannelMask(At(0),node);
                    case "NormalStrength":{
                        string n=At(0).As(3),s=At(1).As(1);
                        return new Expr("vec3("+n+".xy * "+s+",mix(1.0,"+n+".z,clamp("+s+",0.0,1.0)))",3);
                    }
                    case "Triplanar":return Triplanar(context,node);
                    case "Checkerboard":return Checkerboard(context,node);
                    case "ColorMask":{
                        var delta=Temp(new Expr($"distance({At(0).As(3)}, {At(1).As(3)})"));
                        return new Expr($"clamp(1.0 - ({delta} - {At(2).As(1)}) / max({At(4).As(1)}, 0.00001), 0.0, 1.0)");
                    }
                    case "Blend":return Blend(context,node);
                    case "NormalBlend":{
                        string a=At(0).As(3),b=At(1).As(3);
                        if((int?)node["m_BlendMode"]==1){
                            var t=Temp(new Expr(a+" + vec3(0.0,0.0,1.0)",3));
                            var u=Temp(new Expr(b+" * vec3(-1.0,-1.0,1.0)",3));
                            return new Expr(t+" * (dot("+t+","+u+") / max("+t+".z,0.000001)) - "+u,3);
                        }
                        var v=Temp(new Expr("vec3("+a+".xy + "+b+".xy, "+a+".z * "+b+".z)",3));
                        return new Expr(v+" * inversesqrt(max(dot("+v+","+v+"),0.000001))",3);
                    }
                    case "Fresnel":{
                        return new Expr("pow(1.0-clamp(dot(normalize("+At(0).As(3)+"),normalize("+At(1).As(3)+")),0.0,1.0),"+At(2).As(1)+")");
                    }
                    case "ViewDirection":return View((int?)node["m_Space"]??2);
                    case "MainLightDirection":{
                        if(!graph.mesh)throw Gap("main directional light outside mesh pass");
                        SunUniform("sunDirection");
                        return new Expr("sunDirectionInput.xyz",3);
                    }
                    case "TangentVector":case "BitangentVector":return Tangent((int?)node["m_Space"]??0,kind=="BitangentVector");
                    case "SubGraph":return Sub(context,node,port);
                    case "Preview":case "RedirectNodeData":return At(0);
                    case "Rotate":{
                        int unit=(int?)node["m_Unit"]??0;
                        if(unit<0||unit>1)throw Gap("rotation unit");
                        var center=Temp(At(1).Cast(2));
                        var p=Temp(new Expr($"{At(0).As(2)} - {center}",2));
                        var t=Temp(new Expr(At(2).As(1)+(unit==1?" * 0.01745329252":"")));
                        var cs=Temp(new Expr($"vec2(cos({t}), sin({t}))",2));
                        return new Expr($"{center} + {p} * {cs}.x + vec2({p}.y, -{p}.x) * {cs}.y",2);
                    }
                    case "InverseLerp":{
                        var a=At(0);var b=At(1);var value=At(2);
                        int n=Resolve(a,b,value);
                        // A collapsed range has no finite reciprocal. Use a unit
                        // span for that channel, as observed in the Metal Player.
                        // Preserve reversed and very small nonzero ranges.
                        var delta=Result(new Expr(b.As(n)+" - "+a.As(n),n));
                        string Safe(string d)=>"("+d+" == 0.0 ? 1.0 : "+d+")";
                        string denominator=n==1?Safe(delta.code):
                            Type(n)+"("+string.Join(",",Enumerable.Range(0,n).Select(
                                i=>Safe(delta.code+"."+"xyzw"[i])))+")";
                        return new Expr("("+value.As(n)+" - "+a.As(n)+") / "+denominator,n);
                    }
                    case "Texture2DAsset":return ConstantTexture(node["m_Texture"]);
                    case "LightTexture":return Light((int?)node["m_BlendStyle"]??0);
                    case "SampleTexture2DLOD":
                    case "SampleTexture2D":{
                        bool lod=kind=="SampleTexture2DLOD";
                        // Lens textures currently carry a single encoded level.
                        // Vertex sampling must explicitly target level zero.
                        if((vert&&!lod)||(int?)node["m_MipSamplingMode"]>0||
                            lod&&(context.source.Edge(node,4)!=null||(double?)context.source.Pin(node,4)?["m_Value"]!=0))
                            throw Gap("mip level or vertex texture");
                        var tex=At(1);var uv=At(2);
                        if(tex.width!=0)throw Gap("texture sample source");
                        string key=Key(Id(node),-992);
                        if(!context.registers.TryGetValue(key,out var sample)){
                            var binding=Sampler(context,node,tex,3);
                            if(binding?.tiling==true){
                                var st=Binding(binding.key+"_ST","tiling",4,new JArray(1,1,0,0));
                                uv=Temp(new Expr(uv.As(2)+" * "+st+".xy + "+st+".zw",2));
                            }
                            sample=Sample(tex,uv,binding,(int?)node["m_TextureType"]??0,(int?)node["m_NormalMapSpace"]==1);
                            context.registers[key]=sample;
                        }
                        if(port==0)return sample;
                        int first=lod?5:4;
                        if(port<first||port>=first+4)throw Gap("texture channel");
                        return Swizzle(sample,port-first);
                    }
                    case "VertexColor":
                        if(graph.mesh){graph.colors=true;return new Expr("system.getSurfaceColor()",4);}
                        if(!vert)tint=true;
                        return new Expr(ColorInput,4);
                    case "SceneColor":{
                        if(vert||graph.mesh)throw Gap("scene color requires a transparent panel fragment");
                        var pin=context.source.Pin(node,0);
                        Expr uv;
                        if(context.source.Edge(node,0)!=null)uv=At(0);
                        else if(pin!=null&&Kind(pin)=="ScreenPositionMaterialSlot"&&((int?)pin["m_ScreenSpaceType"]??0)==0)
                            uv=new Expr("system.getScreenUVCoord()",2);
                        else throw Gap("scene color UV");
                        var tex=Binding("_CameraOpaqueTexture","opaque",0);
                        return Sample(tex,uv,null,0,false).Cast(3);
                    }
                    case "ScreenPosition":
                        if(vert||(int?)node["m_ScreenSpaceType"]>0)throw Gap("screen position mode");
                        return new Expr("vec4(system.getScreenUVCoord(), 0.0, 1.0)",4);
                    case "CustomInterpolator":return Interpolator(node,port);
                    case "UV":return Uv((int?)node["m_OutputChannel"]??0,4);
                    case "Time":{
                        if(port<0||port>4)throw Gap("time port");
                        if(port==4)return Binding("smooth","smooth",1);
                        var clock=Binding("time","time",4);
                        return Swizzle(clock,Math.Min(port,3));
                    }
                    case "Position":return Position((int?)node["m_Space"]??0);
                    case "NormalVector":return graph.mesh?Normal((int?)node["m_Space"]??0):new Expr("system.getSurfaceNormalObjectSpace() * vec3(1.0,1.0,-1.0)",3);
                    case "Transform":{
                        var conversion=node["m_Conversion"];
                        return Transform(At(0),(int)conversion["from"],(int)conversion["to"],(int?)node["m_ConversionType"]??0,
                            (bool?)node["m_Normalize"]??false);
                    }
                    case "Color":return ColorConstant(node);
                    case "Boolean":return Literal(node["m_Value"],1);
                    case "PolarCoordinates":{
                        var point=Temp(new Expr("("+At(0).As(2)+" - "+At(1).As(2)+")",2));
                        // Shader Graph uses an upward zero and 6.28, including
                        // for repeated patterns where changing the scale moves seams.
                        var radius="(length("+point+") * 2.0 * "+At(2).As(1)+")";
                        var angle="(("+point+".x == 0.0 && "+point+".y == 0.0) ? 0.0 : atan("+point+".x, "+point+".y))";
                        return new Expr("vec2("+radius+", "+angle+" / 6.28 * "+At(3).As(1)+")",2);
                    }
                    case "Constant":{
                        var number=((int?)node["m_constant"]??0) switch {
                            0=>3.1415926f,1=>6.28318530f,2=>1.618034f,3=>2.718282f,4=>1.414214f,
                            _=>throw Gap("math constant")
                        };
                        return new Expr(Scalar(number));
                    }
                    case "Posterize":{
                        var a=At(0);var b=At(1);int n=Resolve(a,b);
                        return new Expr("(floor("+a.As(n)+" * "+b.As(n)+") / "+b.As(n)+")",n);
                    }
                    case "Arctangent2":return Binary("atan",true);
                    case "Round":return RoundEven(At(0));
                    case "Comparison":{
                        string op=((int?)node["m_ComparisonType"]??0) switch {
                            0=>"==",1=>"!=",2=>"<",3=>"<=",4=>">",5=>">=",_=>throw Gap("comparison mode")
                        };
                        return new Expr("("+At(0).As(1)+" "+op+" "+At(1).As(1)+" ? 1.0 : 0.0)");
                    }
                    case "Or":case "And":{
                        var a=At(0);var b=At(1);
                        return new Expr("(("+a.As(1)+" != 0.0) "+(kind=="Or"?"||":"&&")+" ("+b.As(1)+" != 0.0) ? 1.0 : 0.0)");
                    }
                    case "Not":return new Expr("("+At(0).As(1)+" == 0.0 ? 1.0 : 0.0)");
                    case "Reciprocal":{
                        var a=At(0);
                        return new Expr("(1.0 / "+a+")",a.width);
                    }
                    case "ReciprocalSquareRoot":return Unary("inversesqrt");
                    case "Slider":return Literal(node["m_Value"]?["x"],1);
                    case "Vector1":case "Vector2":case "Vector3":case "Vector4":{
                        int n=kind[6]-'0';
                        // Asset versions predating input slots store their
                        // constant directly. Connected inputs take priority.
                        if(context.source.Pin(node,1)==null&&node["m_Value"]!=null&&
                            !Enumerable.Range(1,n).Any(i=>context.source.Edge(node,i)!=null||context.source.Pin(node,i)!=null))
                            return Literal(node["m_Value"],n);
                        if(n==1)return At(1).Cast(1);
                        return new Expr(Type(n)+"("+string.Join(",",Enumerable.Range(1,n).Select(i=>At(i).As(1)))+")",n);
                    }
                    case "Split":
                        if(port<1||port>4)throw Gap("split output");
                        return Swizzle(At(0),port-1);
                    case "Combine":{
                        int n=port==4?4:port==5?3:2;
                        return new Expr(Type(n)+"("+string.Join(",",Enumerable.Range(0,n).Select(i=>At(i).As(1)))+")",n);
                    }
                    case "Add":return Binary("+");
                    case "Subtract":return Binary("-");
                    case "Multiply":return Binary("*");
                    case "Divide":return Binary("/");
                    case "Minimum":return Binary("min",true);
                    case "Maximum":return Binary("max",true);
                    case "Modulo":{
                        var a=At(0);var b=At(1);int n=Resolve(a,b);
                        return new Expr("sign("+a.As(n)+") * mod(abs("+a.As(n)+"), abs("+b.As(n)+"))",n);
                    }
                    case "Power":{
                        var a=At(0);var b=At(1);int n=Resolve(a,b);
                        return new Expr("pow(abs("+a.As(n)+"),"+b.As(n)+")",n);
                    }
                    case "SquareRoot":return Unary("sqrt");
                    case "Exponential":return Unary((int?)node["m_ExponentialBase"]==1?"exp2":"exp");
                    case "DegreesToRadians":return Unary("radians");case "RadiansToDegrees":return Unary("degrees");
                    case "Sine":return Unary("sin");case "Cosine":return Unary("cos");
                    case "Tangent":return Unary("tan");case "Arctangent":return Unary("atan");
                    case "Arcsine":return Unary("asin");case "Arccosine":return Unary("acos");
                    case "Absolute":return Unary("abs");case "Floor":return Unary("floor");
                    case "Ceiling":return Unary("ceil");case "Fraction":return Unary("fract");
                    case "Sign":return Unary("sign");case "Normalize":return Unary("normalize");
                    case "Negate":return Unary("-");
                    case "OneMinus":{var a=At(0);return new Expr("1.0 - ("+a+")",a.width);}
                    case "Saturate":{var a=At(0);return new Expr("clamp("+a+", 0.0, 1.0)",a.width);}
                    case "Step":return Binary("step",true);
                    case "Smoothstep":case "SmoothStep":return Ternary("smoothstep");
                    case "Lerp":return Ternary("mix");
                    case "Clamp":return Ternary("clamp");
                    case "Branch":{
                        var a=At(1);var b=At(2);int n=Resolve(a,b);
                        return new Expr("("+At(0).As(1)+" != 0.0 ? "+a.As(n)+" : "+b.As(n)+")",n);
                    }
                    case "DotProduct":case "Distance":{
                        var a=At(0);var b=At(1);int n=Resolve(a,b);
                        return new Expr((kind=="DotProduct"?"dot":"distance")+"("+a.As(n)+","+b.As(n)+")");
                    }
                    case "CrossProduct":return new Expr("cross("+At(0).As(3)+","+At(1).As(3)+")",3);
                    case "Length":return new Expr("length("+At(0)+")");
                    case "Remap":{
                        var a=At(0);var l=At(1);var r=At(2);
                        return new Expr(r+".x + ("+a+" - "+l+".x) * ("+r+".y - "+r+".x) / ("+l+".y - "+l+".x)",a.width);
                    }
                    case "TilingAndOffset":return new Expr(At(0).As(2)+" * "+At(1).As(2)+" + "+At(2).As(2),2);
                    case "RotateAboutAxis":{
                        var a=At(0).As(3);var axis=Temp(new Expr("normalize("+At(1).As(3)+")",3));
                        var angle=Temp(new Expr(At(2).As(1)+((int?)node["m_Unit"]==1?" * 0.01745329252":"")));
                        return new Expr(a+" * cos("+angle+") + cross("+axis+","+a+") * sin("+angle+") + "+
                            axis+" * dot("+axis+","+a+") * (1.0 - cos("+angle+"))",3);
                    }
                    case "Gradient":return new Expr("",-1,node);
                    case "SampleGradient":return Gradient(At(0).gradient,At(1),(int?)node["m_SGVersion"]??0);
                    case "NormalFromHeight":{
                        if(vert)throw Gap("vertex derivative");
                        var h=At(0);var strength=At(2);
                        return new Expr("normalize(vec3(-dFdx("+h+"),-dFdy("+h+"),1.0/max("+strength+",0.0001)))",3);
                    }
                    case "GradientNoise":case "Noise":{
                        library.Add("hash");
                        library.Add("noise");
                        return new Expr((kind=="GradientNoise"?"psGradient":"psNoise")+"("+At(0).As(2)+" * "+At(1).As(1)+")");
                    }
                    case "Voronoi":{
                        library.Add("hash");library.Add("cells");
                        return new Expr("psCells("+At(0).As(2)+" * "+At(2).As(1)+","+At(1).As(1)+")"+(port==4?".y":".x"));
                    }
                    default:throw Gap("unsupported "+kind);
                }
            }

            Expr Position(int space)
            {
                var p=new Expr("(system.getSurfacePositionObjectSpace() * vec3(1.0,1.0,-1.0))",3);
                if(graph.toolkit&&space==0)
                    return new Expr("(system.getSurfacePositionObjectSpace() * vec3(1.0,-1.0,-1.0) + vec3("+PanelRow()+".zw*0.5,0.0))",3);
                return Transform(p,0,space,0,false);
            }
            Expr Transform(Expr expr,int from,int to,int kind,bool normalize)
            {
                if(from==4)from=2;
                if(to==4)to=2;
                if(from==to)return expr.Cast(3);
                if(graph.mesh&&(kind==1||kind==2)){
                    if(from==3&&(to==2||to==0)){
                        var world=OutOfTangent(expr,normalize);
                        return to==0?Transform(world,2,0,kind,normalize):world;
                    }
                    if(to==3&&(from==2||from==0)){
                        var world=from==0?Transform(expr,0,2,kind,normalize):expr;
                        var tangent=InTangent(ToLens(world,normalize));
                        return normalize?new Expr("normalize("+tangent+")",3):tangent;
                    }
                }
                if(graph.mesh&&kind==2&&(from==0&&to==2||from==2&&to==0)){
                    library.Add("rotation");
                    string factor=Binding("scale","scale",3).code;
                    string turn=Binding("rotation","rotation",4).code;
                    string normal=from==0?"psTurn("+turn+", "+expr.As(3)+" / "+factor+")":
                        "psTurn(vec4(-"+turn+".xyz,"+turn+".w), "+expr.As(3)+") * "+factor;
                    return new Expr(normalize?"normalize("+normal+")":normal,3);
                }
                if((from!=0&&from!=2)||(to!=0&&to!=2)||kind>1)throw Gap("transform space");
                library.Add("rotation");
                string p=expr.As(3);
                string scale=Binding("scale","scale",3).code;
                string q=Binding("rotation","rotation",4).code;
                string translation=kind==0?Binding("position","position",3).code:"vec3(0.0)";
                string transformed=from==0?"psTurn("+q+", "+p+" * "+scale+") + "+translation:
                    "psTurn(vec4(-"+q+".xyz,"+q+".w), "+p+" - "+translation+") / "+scale;
                return new Expr(kind!=0&&normalize?"normalize("+transformed+")":transformed,3);
            }
            Expr Gradient(JObject ramp,Expr at,int version)
            {
                ramp=GradientKeys(ramp);
                int mode=(int?)ramp["m_SerializableMode"]??0;
                if(mode<0||mode>2||mode==2&&version==0)throw Gap("gradient interpolation");
                Expr Stop(JToken key,int size)=>Literal(mode==2&&size==3?PerceptualKey(key):key,size);
                Expr Interpolate(string key,int size,string time)
                {
                    var keys=(JArray)ramp[key];
                    if(keys==null||keys.Count<1||keys.Count>8)throw Gap("gradient key count");
                    var v=Stop(keys[0],size);
                    for(int i=1;i<keys.Count;i++){
                        double a=(double)keys[i-1][time],b=(double)keys[i][time];
                        // Fixed gradients change just after the preceding
                        // key. Using the end key overlaps adjacent transform
                        // bands and adds two positions for the same vertex.
                        string t=mode==1||b<=a?
                            "step("+Scalar(FixedThreshold(a,b))+","+at+")":"clamp(("+at+" - "+Scalar(a)+") / "+Scalar(b-a)+",0.0,1.0)";
                        v=Temp(new Expr("mix("+v+","+Stop(keys[i],size)+","+t+")",size));
                    }
                    return v;
                }
                var color=Interpolate("m_SerializableColorKeys",3,"w");
                var alpha=Interpolate("m_SerializableAlphaKeys",1,"y");
                if(mode==2){
                    var abc=Temp(new Expr($"vec3({color}.x) + {color}.y * vec3(0.396337778,-0.105561346,-0.089484178) + {color}.z * vec3(0.215803757,-0.063854173,-1.291485548)",3));
                    var v=Temp(new Expr($"{abc} * {abc} * {abc}",3));
                    color=Temp(new Expr($"{v}.x * vec3(4.076741662,-1.268438005,-0.004196086) + {v}.y * vec3(-3.307711591,2.609757401,-0.703418615) + {v}.z * vec3(0.230969929,-0.341319396,1.707614701)",3));
                }
                if(version==0&&graph.linear){
                    library.Add("decode");
                    color=new Expr($"psLinear({color})",3);
                }else if(version>0&&!graph.linear){
                    color=new Expr($"mix({color}*12.92,1.055*pow(max({color},vec3(0.0)),vec3(0.416666667))-vec3(0.055),step(vec3(0.0031308),{color}))",3);
                }
                return new Expr($"vec4({color},{alpha})",4);
            }
            // Noise and Voronoi use deterministic spatial hashes. Their seeds
            // differ from Unity's platform-specific HLSL implementations.
            internal string Helpers=>AdjustmentHelpers+(library.Contains("decode")?@"
            vec3 psLinear(vec3 c) {
                return mix(c / 12.92, pow((max(c,vec3(0.0)) + 0.055) / 1.055, vec3(2.4)), step(vec3(0.04045),c));
            }
": "")+(library.Contains("rotation")?@"
            vec3 psTurn(vec4 q, vec3 v) {
                return v + 2.0 * cross(q.xyz, cross(q.xyz,v) + q.w*v);
            }
": "")+(library.Contains("hash")?@"
            vec2 psHash(vec2 u) {
                vec2 a = mod(u,vec2(251.0));
                vec2 b = fract(a * vec2(0.1731,0.2571) + a.yx * vec2(0.7913,0.1411));
                b += dot(b.yx,b+13.15);
                return fract(b*b + b.yx*11.7);
            }
": "")+(library.Contains("noise")?@"
            float psCorner(vec2 cell, vec2 at) {
                float t = psHash(cell).x * 6.2831853;
                return dot(vec2(cos(t),sin(t)),at);
            }
            float psGradient(vec2 p) {
                vec2 x = vec2(1.0,0.0);
                vec2 y = x.yx;
                vec2 c = floor(p);
                vec2 f = fract(p);
                vec2 t = f*f*f*(f*(6.0*f-15.0)+10.0);
                float l = mix(psCorner(c,f),psCorner(c+x,f-x),t.x);
                float h = mix(psCorner(c+y,f-y),psCorner(c+x+y,f-x-y),t.x);
                return 0.5 + mix(l,h,t.y);
            }
            float psValue(vec2 p) {
                vec2 x = vec2(1.0,0.0);
                vec2 y = x.yx;
                vec2 c = floor(p);
                vec2 f = fract(p);
                vec2 t = f*f*(3.0-2.0*f);
                return mix(mix(psHash(c).x,psHash(c+x).x,t.x),mix(psHash(c+y).x,psHash(c+x+y).x,t.x),t.y);
            }
            float psNoise(vec2 p) {
                return 0.125*psValue(p)+0.25*psValue(p*0.5)+0.5*psValue(p*0.25);
            }
": "")+(library.Contains("cells")?@"
            vec2 psCells(vec2 p,float angle) {
                vec2 cell = floor(p);
                vec2 local = fract(p);
                vec2 nearest = vec2(10.0,0.0);
                for (int row=0;row<3;row++) {
                    for (int col=0;col<3;col++) {
                        vec2 offset = vec2(float(col)-1.0,float(row)-1.0);
                        vec2 h = psHash(cell+offset);
                        vec2 point = 0.5 + 0.5 * vec2(sin(angle*h.y),cos(angle*h.x));
                        float d = length(offset+point-local);
                        if (d<nearest.x) nearest=vec2(d,point.x);
                    }
                }
                return nearest;
            }
": "");
        }
    }
}
