using System;
using Newtonsoft.Json.Linq;

namespace PolySpecs.Editor
{
    internal sealed partial class PanelShader
    {
        // A Gradient node stores vectors. A slot or a property can instead
        // store Unity's native key array with separate 16-bit time lines.
        // Do not turn unused keys at the tail into extra stops.
        internal static JObject GradientKeys(JObject ramp)
        {
            if(ramp==null)throw Gap("missing gradient keys");
            if(ramp["m_SerializableColorKeys"]!=null)return ramp;
            var keys=ramp["m_Gradient"] as JObject??ramp;
            if(keys["m_SerializableColorKeys"]!=null)return keys;
            JArray Unpack(bool color)
            {
                int count=(int?)keys[color?"m_NumColorKeys":"m_NumAlphaKeys"]??0;
                if(count<1||count>8)throw Gap("gradient key count");
                int previous=-1;
                var rows=new JArray();
                for(int i=0;i<count;i++){
                    var value=keys["key"+i] as JObject;
                    int time=(int?)keys[(color?"ctime":"atime")+i]??-1;
                    if(time<0||time>65535||time<previous||value==null)throw Gap("invalid gradient key");
                    previous=time;
                    var t=(double)time/65535;
                    double Channel(string channel)
                    {
                        var v=(double?)value[channel]??double.NaN;
                        if(!double.IsFinite(v))throw Gap("invalid gradient value");
                        return v;
                    }
                    rows.Add(color?new JObject{{"x",Channel("r")},{"y",Channel("g")},{"z",Channel("b")},{"w",t}}:
                        new JObject{{"x",Channel("a")},{"y",t}});
                }
                return rows;
            }
            return new JObject{{"m_SerializableMode",(int?)keys["m_Mode"]??0},
                {"m_SerializableColorKeys",Unpack(true)},{"m_SerializableAlphaKeys",Unpack(false)}};
        }

        static JObject PerceptualKey(JToken key)
        {
            double r=(double)key["x"],g=(double)key["y"],b=(double)key["z"];
            double Root(double v)=>Math.Sign(v)*Math.Pow(Math.Abs(v),1.0/3);
            double l=Root(.4122214708*r+.5363325363*g+.0514459929*b);
            double m=Root(.2119034982*r+.6806995451*g+.1073969566*b);
            double s=Root(.0883024619*r+.2817188376*g+.6299787005*b);
            return new JObject{
                {"x",.2104542553*l+.7936177850*m-.0040720468*s},
                {"y",1.9779984951*l-2.4285922050*m+.4505937099*s},
                {"z",.0259040371*l+.7827717662*m-.8086757660*s}};
        }

        sealed partial class Stage
        {
            Expr ObjectInfo(int port)
            {
                if(!graph.mesh)throw Gap("object data outside a mesh");
                switch(port){
                    case 0:return Binding("position","position",3);
                    case 1:return new Expr("abs("+Binding("scale","scale",3)+")",3);
                    case 2:return Binding("boundsMin","boundsMin",3);
                    case 3:return Binding("boundsMax","boundsMax",3);
                    case 4:return Binding("boundsSize","boundsSize",3);
                    default:throw Gap("object output");
                }
            }

            Expr Shape(Context context,JObject node,string kind)
            {
                if(vert)throw Gap("shape derivative in vertex stage");
                string Arg(int index)=>Input(context,node,index).As(1);
                var uv=Temp(new Expr(Input(context,node,0).As(2)+" * 2.0 - vec2(1.0)",2));
                int i=kind=="Ellipse"||kind=="Polygon"?2:1;
                var size=Temp(new Expr($"vec2({Arg(i)}, {Arg(i+1)})",2));
                // Explicit derivatives keep the edge width in screen pixels.
                string Pixel(Expr v)=>$"(abs(dFdx({v})) + abs(dFdy({v})))";
                Expr Fade(Expr d)=>new Expr($"clamp((1.0 - {d}) / max({Pixel(d)}, 0.00001), 0.0, 1.0)");
                if(kind=="Ellipse")return Fade(Temp(new Expr($"length({uv} / max(abs({size}), vec2(0.00001)))")));
                if(kind=="Polygon"){
                    var angle=Temp(new Expr($"6.28318530718 / max(abs({Arg(1)}), 2.00001)"));
                    var point=Temp(new Expr($"{uv} * vec2(1.0,-1.0) / (max(abs({size}), vec2(0.00001)) * cos(0.5 * {angle}))",2));
                    var phase=Temp(new Expr($"atan({point}.x, {point}.y + 0.0000001)"));
                    return Fade(Temp(new Expr($"length({point}) * cos(floor(0.5 + {phase} / {angle}) * {angle} - {phase})")));
                }
                var edge=Temp(new Expr($"abs({uv}) - {size}",2));
                if(kind=="RoundedRectangle"){
                    var radius=Temp(new Expr($"max(0.00001,min(abs({Arg(3)} * 2.0),min(abs({size}.x),abs({size}.y))))"));
                    return Fade(Temp(new Expr($"length(max(vec2(0.0), {edge} + vec2({radius}))) / {radius}")));
                }
                if((int?)node["m_ClampType"]==1){
                    var k=Temp(new Expr($"vec2(1.0) / clamp({Pixel(uv)},vec2(0.00001),vec2(0.5))",2));
                    var area=Temp(new Expr($"min(clamp(vec2(0.5) - {edge} * {k},0.0,1.0),2.0 * {size} * {k})",2));
                    return new Expr($"{area}.x * {area}.y");
                }
                var fill=Temp(new Expr($"clamp(vec2(1.0) - {edge} / max({Pixel(edge)}, vec2(0.00001)),0.0,1.0)",2));
                return new Expr($"min({fill}.x, {fill}.y)");
            }
        }
    }
}
