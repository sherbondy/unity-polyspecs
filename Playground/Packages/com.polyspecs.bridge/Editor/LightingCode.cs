using System;

namespace PolySpecs.Editor
{
    internal static class LightingCode
    {
        // Use the transformed local axes so a flipped SpriteRenderer or a
        // rotated tilemap also flips or rotates its normal response.
        internal static void Normal(Action<string> emit,string normal)
        {
            emit("vec3 surfaceN = "+normal+";");
            emit("mat4 modelView = system.getMatrixViewWorld();");
            emit("vec2 basisX = (modelView * vec4(1.0,0.0,0.0,0.0)).xy;");
            emit("vec2 basisY = (modelView * vec4(0.0,1.0,0.0,0.0)).xy;");
            emit("vec2 tilt = basisX * (surfaceN.x / max(length(basisX),0.00001)) + basisY * (surfaceN.y / max(length(basisY),0.00001));");
            emit("vec3 normalDir = normalize(vec3(tilt,max(surfaceN.z,0.00001)));");
        }
        internal static void Response(Action<string> emit,string light,string map,int index)
        {
            // B stores the brightness contributed by normal-aware lights.
            // Leave any ambient, disabled and unlit contribution unchanged.
            string s=index.ToString(),m="moment"+s,x="offset"+s;
            emit("vec3 "+m+" = "+map+".sample(system.getScreenUVCoord()).rgb;");
            emit("vec2 "+x+" = clamp("+m+".xy / max("+m+".z,0.0001) * 2.0 - 1.0,vec2(-1.0),vec2(1.0));");
            emit("vec3 dir"+s+" = vec3("+x+",sqrt(max(0.0,1.0-dot("+x+","+x+"))));");
            emit("float ratio"+s+" = clamp("+m+".z / max(dot("+light+",vec3(0.299,0.587,0.114)),0.0001),0.0,1.0);");
            emit(light+" *= mix(1.0, clamp(dot(normalDir,dir"+s+"),0.0,1.0), ratio"+s+");");
        }
    }
}
