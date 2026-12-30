using System;
using Newtonsoft.Json.Linq;

namespace PolySpecs.Editor
{
    public static partial class LensBuild
    {
        // The same decode and directionality apply to Lit surfaces and the
        // explicit Baked GI node. The two inputs can have different normals.
        internal static void ReadIrradiance(Action<string> emit,string dst,string axis,string uv,bool scale)
        {
            emit("if (bakeInfoInput.x>0.0) {");
            string transform=scale?" * bakeSTInput.xy + bakeSTInput.zw":"";
            emit($"    vec2 bakedUV = ({uv}){transform};");
            emit("    vec4 lightValue = bakeTexInput.sample(bakedUV);");
            emit("    float gain = bakeInfoInput.x;");
            emit("    if (bakeInfoInput.y > 0.0) gain *= pow(max(lightValue.a,0.0),bakeInfoInput.y);");
            emit("    if (bakeInfoInput.z > 0.5) {");
            emit("        vec4 dominant = bakeDirInput.sample(bakedUV);");
            emit($"        gain *= (0.5 + dot({axis},dominant.xyz - vec3(0.5))) / max(dominant.w,0.0001);");
            emit("    }");
            emit($"    {dst} = lightValue.rgb * gain;");
            emit("}");
        }
    }

    internal sealed partial class PanelShader
    {
        internal bool indirect;
        sealed partial class Stage
        {
            Expr Irradiance(Context context,JObject node)
            {
                if(!graph.mesh||vert)throw Gap("baked indirect light outside a mesh fragment");
                if(context.source.Edge(node,4)!=null)throw Gap("realtime lightmap UV");
                // Sample at the renderer's probe when there is no lightmap.
                // A position override would require per-pixel probe volumes.
                if(context.source.Edge(node,2)!=null)throw Gap("per-pixel probe position");
                var normal=Temp(new Expr("normalize("+Input(context,node,0).As(3)+")",3));
                var uv=Input(context,node,3).As(2);
                graph.indirect=true;
                string name="baked"+(++serial);
                LensBuild.ProbeLighting(Emit,name,normal.code);
                LensBuild.ReadIrradiance(Emit,name,normal.code,uv,(bool?)node["m_ApplyScaling"]??true);
                return new Expr(name,3);
            }
            Expr Uv(int channel,int width)
            {
                if(graph.toolkit&&channel>=1&&channel<=3){
                    if(vert)graph.vertexChannels|=1<<(channel-1);
                    else graph.pixelChannels|=1<<(channel-1);
                    return new Expr("psUV"+channel,4).Cast(width);
                }
                if(channel!=0&&(channel!=1||!graph.mesh))throw Gap("additional UV set "+channel);
                var coord=new Expr("system.getSurfaceUVCoord"+channel+"()",2);
                return coord.Cast(width);
            }
        }
    }
}
