using System.Linq;
using Newtonsoft.Json.Linq;

namespace PolySpecs.Editor
{
    internal sealed partial class PanelShader
    {
        sealed partial class Stage
        {
            // A camera node addresses the Unity camera that owns the draw.
            // Allocate one uniform per group, shared by every linked port.
            Expr CameraPort(int port)
            {
                Expr CameraRow(string name)=>Binding(name,name,4);
                switch(port){
                    case 0:return CameraRow("cameraPosition").Cast(3);
                    case 1:return CameraRow("cameraDirection").Cast(3);
                    case 2:return Swizzle(CameraRow("cameraPosition"),3);
                    case 3:case 4:return Swizzle(CameraRow("cameraPlanes"),port-3);
                    case 5:return Swizzle(CameraRow("cameraDirection"),3);
                    case 6:case 7:return Swizzle(CameraRow("cameraPlanes"),port-4);
                    default:throw Gap("camera output");
                }
            }

            Expr Adjust(Context context,JObject node,string kind)
            {
                Expr At(int slot)=>Input(context,node,slot);
                var source=At(0);
                if(kind=="InvertColors"){
                    int width=source.width;
                    if(width<1||width>4)throw Gap("invert colors input");
                    var channels=new[]{"Red","Green","Blue","Alpha"}.Take(width)
                        .Select(name=>(bool?)node["m_"+name+"Channel"]==true?"1.0":"0.0");
                    var mask=width==1?channels.First():Type(width)+"("+string.Join(",",channels)+")";
                    return new Expr($"abs({mask} - {source})",width);
                }
                var rgb=source.As(3);
                switch(kind){
                    case "Contrast":
                        // A half-intensity sRGB grey is the pivot in the
                        // Shader Graph operation. Preserve the HDR range.
                        return new Expr($"({rgb} - 0.21763764) * {At(1).As(1)} + 0.21763764",3);
                    case "Saturation":{
                        var luma=Temp(new Expr($"dot({rgb},vec3(0.2126729,0.7151522,0.0721750))"));
                        return new Expr($"mix(vec3({luma}),{rgb},{At(1).As(1)})",3);
                    }
                    case "ReplaceColor":{
                        var delta=Temp(new Expr($"distance({rgb},{At(1).As(3)})"));
                        var t=Temp(new Expr($"clamp(({delta} - {At(3).As(1)}) / max({At(5).As(1)},0.00001),0.0,1.0)"));
                        return new Expr($"mix({At(2).As(3)},{rgb},{t})",3);
                    }
                    case "ChannelMixer":{
                        var matrix=node["m_ChannelMixer"];
                        string Row(string name){
                            var row=matrix?["out"+name];
                            if(row==null)throw Gap("channel mixer coefficients");
                            return $"dot({rgb},{Literal(row,3)})";
                        }
                        return new Expr("vec3("+Row("Red")+","+Row("Green")+","+Row("Blue")+")",3);
                    }
                    case "Hue":{
                        int mode=(int?)node["m_HueMode"]??0;
                        if(mode!=0&&mode!=1)throw Gap("hue units");
                        library.Add("hue");
                        var turns=At(1).As(1)+(mode==0?" / 360.0":"");
                        return new Expr($"psHue({rgb},{turns})",3);
                    }
                    case "WhiteBalance":
                        library.Add("whiteBalance");
                        return new Expr($"psBalance({rgb},{At(1).As(1)},{At(2).As(1)})",3);
                    default:throw Gap("color adjustment");
                }
            }

            string AdjustmentHelpers=>(library.Contains("hue")?@"
            vec3 psHue(vec3 source, float turns) {
                float high = max(max(source.r,source.g),source.b);
                float low = min(min(source.r,source.g),source.b);
                float span = high - low;
                if (span == 0.0) return source;
                // Shader Graph offsets the HSV peak and adds epsilon to
                // the six-sector divisor. It leaves neutrals untouched.
                float breadth = 6.0 * span + 0.0001;
                float phase = high == source.r ? (source.g-source.b)/breadth :
                    (high == source.g ? (source.b-source.r)/breadth+0.333333333 :
                    (source.r-source.g)/breadth+0.666666667);
                vec3 axis = fract(vec3(phase+turns) + vec3(0.0,0.666666667,0.333333333));
                return (low + 0.0001) + span * clamp(abs(6.0*axis-3.0)-1.0,0.0,1.0);
            }
":"")+(library.Contains("whiteBalance")?@"
            vec3 psBalance(vec3 rgb, float temperature, float tint) {
                float x = 0.31271 - temperature * (temperature < 0.0 ? 0.166666667 : 0.083333333);
                float y = x*(2.87-3.0*x)-0.27509507+tint/12.0;
                vec3 white = vec3(x,y,1.0-x-y)/y;
                vec3 reference = vec3(dot(white,vec3(0.7328,0.4296,-0.1624)),
                                      dot(white,vec3(-0.7036,1.6975,0.0061)),
                                      dot(white,vec3(0.003,0.0136,0.9834)));
                vec3 lms = vec3(dot(rgb,vec3(0.390405,0.549941,0.00892632)),
                                dot(rgb,vec3(0.0708416,0.963172,0.00135775)),
                                dot(rgb,vec3(0.0231082,0.128021,0.936245)));
                lms *= vec3(0.949237,1.03542,1.08728)/reference;
                return vec3(dot(lms,vec3(2.85847,-1.62879,-0.024891)),
                            dot(lms,vec3(-0.210182,1.15820,0.000324281)),
                            dot(lms,vec3(-0.041812,-0.118169,1.06867)));
            }
":"");
        }
    }
}
