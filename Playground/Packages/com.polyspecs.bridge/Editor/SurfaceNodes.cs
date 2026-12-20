using System.Linq;
using Newtonsoft.Json.Linq;

namespace PolySpecs.Editor
{
    internal sealed partial class PanelShader
    {
        sealed partial class Stage
        {
            PanelShader.Input Sampler(Context context,JObject node,Expr tex,int slot)
            {
                if(tex.width!=0)throw Gap("texture sample source");
                var binding=graph.inputs.FirstOrDefault(p=>p.slot+"Input"==tex.code);
                var sampler=context.source.Edge(node,slot);
                if(sampler!=null){
                    var state=context.source.Follow(sampler["m_Node"]);
                    int filter=(int?)state["m_filter"]??0,wrap=(int?)state["m_wrap"]??0;
                    if(binding==null||Kind(state)!="SamplerState"||filter<0||filter>1||wrap<0||wrap>2||
                        (int?)state["m_aniso"]>0)throw Gap("custom sampler");
                    if(binding.filter!=-1&&(binding.filter!=filter||binding.wrap!=wrap))throw Gap("conflicting sampler states");
                    binding.filter=filter;binding.wrap=wrap;
                }
                return binding;
            }
            Expr Sample(Expr tex,Expr uv,PanelShader.Input binding,int textureType,bool objectNormal)
            {
                if(textureType<0||textureType>1)throw Gap("texture encoding");
                var sample=Temp(new Expr(tex+".sample("+uv.As(2)+")",4));
                if(binding?.kind=="light")sample=Temp(new Expr("vec4("+sample+".rgb * 4.0, "+sample+".a)",4));
                else if(textureType==1&&objectNormal){
                    if(binding!=null)binding.kind="normal";
                    sample=Temp(new Expr("vec4("+sample+".rgb * 2.0 - 1.0,"+sample+".a)",4));
                }else if(textureType==1){
                    if(binding!=null)binding.kind="normal";
                    var xy=Temp(new Expr("vec2("+sample+".r * "+sample+".a,"+sample+".g) * 2.0 - 1.0",2));
                    sample=Temp(new Expr("vec4("+xy+", sqrt(max(0.0, 1.0-dot("+xy+","+xy+"))), "+sample+".a)",4));
                }else if(graph.linear){
                    library.Add("decode");
                    sample=Temp(new Expr("vec4(psLinear("+sample+".rgb), "+sample+".a)",4));
                }
                return sample;
            }
            Expr Checkerboard(Context context,JObject node)
            {
                if(vert)throw Gap("checkerboard outside fragment stage");
                Expr At(int port)=>Input(context,node,port);
                var p=Temp(new Expr($"({At(0).As(2)} + 0.5) * {At(3).As(2)}",2));
                var dx=Temp(new Expr($"dFdx({p})",2));
                var dy=Temp(new Expr($"dFdy({p})",2));
                var footprint=Temp(new Expr($"sqrt({dx} * {dx} + {dy} * {dy})",2));
                var edge=Temp(new Expr($"(abs(fract({p} + 0.25) - 0.5) * 4.0 - 1.0)",2));
                var coverage=Temp(new Expr($"clamp({edge} * 0.35 / max({footprint}, vec2(1.0e-7)), -1.0, 1.0)",2));
                var fade=Temp(new Expr($"sqrt(clamp(1.1 - max({footprint}.x, {footprint}.y), 0.0, 1.0))"));
                return new Expr($"mix({At(1).As(3)}, {At(2).As(3)}, 0.5 + 0.5 * {coverage}.x * {coverage}.y * {fade})",3);
            }
            Expr Blend(Context context,JObject node)
            {
                // Shader Graph selects the smallest connected vector and
                // broadcasts scalars. Opacity always remains a scalar.
                Expr from=Input(context,node,0),to=Input(context,node,1);
                int n=Resolve(from,to);
                string a=Temp(from.Cast(n)).code,b=Temp(to.Cast(n)).code;
                string opacity=Input(context,node,3).As(1);
                string half=new Expr("0.5").As(n);
                string bright=$"1.0 - 2.0 * (1.0 - {a}) * (1.0 - {b})";
                string dark=$"2.0 * {a} * {b}";
                string linear=$"{a} + 2.0 * {b} - 1.0";
                string result=((int?)node["m_BlendMode"]??15) switch {
                    0=>$"1.0 - (1.0 - {b}) / ({a} + 1.0e-12)", // Burn
                    1=>$"min({a}, {b})",
                    2=>$"abs({b} - {a})",
                    3=>$"{a} / (1.0 - clamp({b}, 0.000001, 0.999999))",
                    4=>$"{a} / ({b} + 1.0e-12)",
                    5=>$"{a} + {b} - {dark}",
                    6=>$"mix({bright}, {dark}, step({b}, {half}))", // Hard Light
                    7=>$"step(1.0 - {a}, {b})",
                    8=>$"max({a}, {b})",
                    9=>$"{a} + {b} - 1.0",
                    10=>$"{a} + {b}",
                    11=>$"mix(max({linear}, 0.0), min({linear}, 1.0), step(0.5, {b}))",
                    12=>$"{b} + 2.0 * {a} - 1.0",
                    13=>$"{a} * {b}",
                    14=>$"1.0 - abs(1.0 - {a} - {b})",
                    15=>$"mix({bright}, {dark}, step({a}, {half}))", // Overlay
                    16=>$"mix(min(2.0 * {a}, {b}), max(2.0 * {a} - 1.0, {b}), step(0.5, {b}))",
                    17=>$"1.0 - (1.0 - {a}) * (1.0 - {b})",
                    18=>$"mix({dark} + {a} * {a} * (1.0 - 2.0 * {b}), "+
                        $"sqrt(max({a}, 0.0)) * (2.0 * {b} - 1.0) + 2.0 * {a} * (1.0 - {b}), step(0.5, {b}))",
                    19=>$"{a} - {b}",
                    20=>$"mix(1.0 - (1.0 - {b}) / (2.0 * max({a}, 1.0e-12)), "+
                        $"{b} / (2.0 * max(1.0 - {a}, 1.0e-12)), step(0.5, {a}))",
                    21=>b,
                    _=>throw Gap("blend mode")
                };
                return new Expr($"mix({a}, {result}, {opacity})",n);
            }
            Expr Triplanar(Context context,JObject node)
            {
                if(vert)throw Gap("triplanar vertex sampling");
                Expr At(int i)=>Input(context,node,i);
                var texture=At(1);
                var binding=Sampler(context,node,texture,2);
                var uv=Temp(new Expr(At(3).As(3)+" * "+At(5).As(1),3));
                var normal=Temp(At(4).Cast(3));
                // Divide by the largest axis before exponentiation so
                // high exponents cannot underflow on all axes at once.
                var a=Temp(new Expr($"max(abs({normal}), vec3(1.0e-7))",3));
                var axis=Temp(new Expr($"{a} / max(max({a}.x,{a}.y),{a}.z)",3));
                var power=Temp(new Expr($"pow({axis}, vec3(clamp({At(6).As(1)},0.0,159.0)))",3));
                var w=Temp(new Expr($"{power} / dot({power},vec3(1.0))",3));
                Expr Read(string plane)=>Sample(texture,new Expr(uv+"."+plane,2),binding,(int?)node["m_TextureType"]??0,false);
                var x=Read("zy");var y=Read("xz");var z=Read("xy");
                if((int?)node["m_TextureType"]!=1)
                    return new Expr($"{x} * {w}.x + {y} * {w}.y + {z} * {w}.z",4);
                // Blend the three detail normals in the projection space,
                // then apply the same normal transform as a Transform node.
                var nx=Temp(new Expr($"vec3({x}.xy + {normal}.zy, abs({x}.z) * {normal}.x)",3));
                var ny=Temp(new Expr($"vec3({y}.xy + {normal}.xz, abs({y}.z) * {normal}.y)",3));
                var nz=Temp(new Expr($"vec3({z}.xy + {normal}.xy, abs({z}.z) * {normal}.z)",3));
                var detail=Temp(new Expr($"{nx}.zyx * {w}.x + {ny}.xzy * {w}.y + {nz} * {w}.z",3));
                var mapped=Transform(detail,(int?)node["m_InputSpace"]??4,(int?)node["m_NormalOutputSpace"]??3,2,true);
                return new Expr($"vec4(normalize({mapped}), 1.0)",4);
            }
        }
    }
}
