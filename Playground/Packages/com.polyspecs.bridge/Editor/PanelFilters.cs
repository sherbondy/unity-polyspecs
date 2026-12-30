using System.Collections.Generic;

namespace PolySpecs.Editor
{
    public static partial class LensBuild
    {
        static void PanelFilterProgram(string assets,string presets,int index,PanelShader.FilterKernel kernel)
        {
            var parameters=new List<string>{"fxTexel","fxRegion","fxClipX","fxClipY"};
            for(int i=0;i<kernel.inputs.Count;i++)parameters.Add("fxBind"+i);
            PanelSurface(assets,presets,"panelFilter"+index,9550+5*index,(texture,emit)=>{
                emit("vec2 fxUV=system.getSurfaceUVCoord0();");
                emit("vec4 fxResult;");
                // The fragment comes only from the typed expression compiler.
                foreach(var line in kernel.body.Split('\n'))
                    if(!string.IsNullOrWhiteSpace(line))emit(line.TrimEnd('\r').Replace("result = ","fxResult = "));
                emit("vec3 fxPoint=vec3(fxUV,1.0);");
                emit("vec2 fxLocal=vec2(dot(fxPoint,fxClipXInput.xyz),dot(fxPoint,fxClipYInput.xyz));");
                emit("float fxMask=step(0.0,min(fxLocal.x,fxLocal.y))*step(max(fxLocal.x,fxLocal.y),1.0);");
                emit("vec2 fxEdge=min(fxUV-fxRegionInput.xy,fxRegionInput.xy+fxRegionInput.zw-fxUV);");
                emit("result=fxResult*(fxMask*step(0.0,min(fxEdge.x,fxEdge.y)));");
            },parameters:parameters.ToArray());
        }

        // All inputs are rendered UI. No external camera texture enters this
        // graph. Each tap is evaluated on premultiplied RGBA so translucent
        // glyphs and rounded borders don't pick up a fringe in a blur.
        static void PanelFilterSurface(string assets,string presets)
        {
            PanelSurface(assets,presets,"panelEffect",9540,(texture,emit)=>{
                texture("fxSource","Unblurred source");
                emit("vec2 uv=system.getSurfaceUVCoord0();");
                emit("vec2 pos=uv+fxShiftInput.xy;");
                emit("vec4 pixel=baseTexture.sample(pos);");
                emit("pixel*=step(0.0,min(pos.x,pos.y))*step(max(pos.x,pos.y),1.0);");
                emit("if(fxShiftInput.z<1.0){");
                emit("pixel*=fxShiftInput.z;");
                // Two offset/weight pairs per vector. Branches depend
                // only on pass uniforms, so small radii skip outer taps.
                for(int i=0;i<8;i++){
                    var tap="fxTap"+(i/2)+"Input";
                    var offset=tap+(i%2==0?".x":".z");
                    var weight=tap+(i%2==0?".y":".w");
                    emit("if("+weight+">0.0){");
                    foreach(var sign in new[]{"-","+"}){
                        var loc="loc"+i+(sign=="-"?"a":"b");
                        emit($"vec2 {loc}=pos{sign}fxAxisInput.xy*{offset};");
                        emit($"pixel+=baseTexture.sample({loc})*({weight}*step(0.0,min({loc}.x,{loc}.y))*step(max({loc}.x,{loc}.y),1.0));");
                    }
                    emit("}");
                }
                emit("}");
                emit("if(fxShiftInput.w>0.5){");
                emit("vec4 original=fxSourceInput.sample(uv);");
                emit("pixel=original+fxShadowInput*(pixel.a*(1.0-original.a));");
                emit("}");
                emit("float coverage=clamp(pixel.a*colorInput1.w,0.0,1.0);");
                emit("vec3 rgb=vec3(dot(pixel,fxRedInput),dot(pixel,fxGreenInput),dot(pixel,fxBlueInput));");
                emit("vec3 h=vec3(uv,1.0);");
                emit("vec2 local=vec2(dot(h,fxClipXInput.xyz),dot(h,fxClipYInput.xyz));");
                emit("float mask=step(0.0,min(local.x,local.y))*step(max(local.x,local.y),1.0);");
                emit("result=mask*vec4(clamp(rgb,vec3(0.0),vec3(coverage)),coverage);");
            },parameters:new[]{"fxShift","fxShadow","fxRed","fxGreen","fxBlue","fxClipX","fxClipY",
                "fxAxis","fxTap0","fxTap1","fxTap2","fxTap3"});
        }
    }
}
