using System;
using System.Collections.Generic;
using System.Linq;
using System.Reflection;
using Newtonsoft.Json.Linq;
using UnityEngine;
using UnityEngine.Experimental.Rendering;

namespace PolySpecs.Editor
{
    internal sealed partial class ScriptCompiler
    {
        // Format conversions are properties of the selected Unity graphics
        // profile. Export the exact lookup columns used by the player, and
        // keep Lens capabilities separate from the editor's SystemInfo.
        readonly HashSet<string> formatQueries=new HashSet<string>();
        bool formatsNeeded;
        internal bool UsesFormats=>formatsNeeded||formatQueries.Count!=0;

        string GraphicsSignature(string type,string name,ParameterInfo[] pars)
        {
            bool util=type=="Experimental.Rendering.GraphicsFormatUtility";
            if(type=="SystemInfo"&&name=="GetTiledRenderTargetStorageSize")formatQueries.Add("GetBlockSize");
            bool device=(type=="SystemInfo"||type==UniversalPrefix+"RenderingUtils")&&(name=="GetTiledRenderTargetStorageSize"||name=="GetGraphicsFormat"||name=="IsFormatSupported"||
                name=="GetCompatibleFormat"||name=="SupportsTextureFormat"||name.Contains("RenderTextureFormat"));
            bool surface=type=="CustomRenderTexture"&&name==".ctor"||type=="RenderTextureDescriptor"||type=="RenderTexture"&&(name==".ctor"||
                name=="SupportsStencil"||name=="GetTemporary"||name.StartsWith("set_",StringComparison.Ordinal)&&name!="set_active")||
                type=="Rendering.CommandBuffer"&&name=="GetTemporaryRT";
            bool attachment=type=="Rendering.CommandBuffer"&&(name=="SetRenderTarget"||name=="Blit")||
                type=="Graphics"&&name=="SetRenderTarget";
            if(!util&&!device&&!surface&&!attachment)return null;
            if(util){
                formatQueries.Add(name);
                if(name.StartsWith("ComputeMip",StringComparison.Ordinal)){
                    formatQueries.Add("GetBlockSize");formatQueries.Add("GetBlockWidth");
                    formatQueries.Add("GetBlockHeight");formatQueries.Add("IsPVRTCFormat");
                }
            }
            if(device||surface||type=="XR.XRSettings")formatsNeeded=true;
            if(surface||device){
                foreach(var call in new[]{"GetRenderTextureFormat","IsSRGBFormat","GetSRGBFormat","GetLinearFormat",
                    "GetDepthBits","GetGraphicsFormat","IsDepthFormat","IsStencilFormat","HasAlphaChannel"})
                    formatQueries.Add(call);
            }
            return string.Join("/",pars.Select(p=>p.ParameterType.Name));
        }

        internal JObject FormatProfile()
        {
            var data=new JObject{{"linear",QualitySettings.activeColorSpace==ColorSpace.Linear}};
            var methods=typeof(GraphicsFormatUtility).GetMethods(BindingFlags.Static|BindingFlags.Public)
                .Where(m=>m.GetParameters().Length==1&&formatQueries.Contains(m.Name))
                .OrderBy(m=>m.Name,StringComparer.Ordinal).ToArray();
            foreach(var t in new[]{typeof(GraphicsFormat),typeof(TextureFormat),typeof(RenderTextureFormat)}){
                var unary=methods.Where(m=>m.GetParameters()[0].ParameterType==t).ToArray();
                bool pair=t!=typeof(GraphicsFormat)&&formatQueries.Contains("GetGraphicsFormat");
                if(unary.Length==0&&!pair)continue;
                var table=new JObject();
                var fields=t.GetFields(BindingFlags.Public|BindingFlags.Static)
                    .Where(f=>!f.IsDefined(typeof(ObsoleteAttribute),false))
                    .Select(f=>f.GetValue(null)).Distinct().OrderBy(f=>Convert.ToInt32(f)).ToArray();
                var keys=new JArray(unary.Select(m=>m.Name));
                if(pair){keys.Add("linear");keys.Add("srgb");}
                table["keys"]=keys;
                foreach(var item in fields){
                    var row=new JArray();
                    foreach(var method in unary){
                        object value;
                        try{value=method.Invoke(null,new[]{item});}
                        catch(TargetInvocationException e)when(e.InnerException is ArgumentException){
                            row.Add(JValue.CreateNull());
                            continue;
                        }
                        row.Add(value is string text?new JValue(text):new JValue(Convert.ToInt32(value)));
                    }
                    if(pair){
                        foreach(var srgb in new[]{false,true})
                            row.Add((int)(item is TextureFormat texture?
                                GraphicsFormatUtility.GetGraphicsFormat(texture,srgb):
                                GraphicsFormatUtility.GetGraphicsFormat((RenderTextureFormat)item,srgb)));
                    }
                    table[Convert.ToInt32(item).ToString()]=row;
                }
                data[t.Name]=table;
            }
            if(UsesFormats){
                var defaults=new JObject();
                foreach(DefaultFormat fmt in Enum.GetValues(typeof(DefaultFormat)))
                    defaults[((int)fmt).ToString()]=(int)SystemInfo.GetGraphicsFormat(fmt);
                data["defaults"]=defaults;
                var depths=new JArray();
                foreach(int bits in new[]{0,16,24,32})
                    depths.Add(new JArray(bits,(int)GraphicsFormatUtility.GetDepthStencilFormat(bits),
                        (int)GraphicsFormatUtility.GetDepthStencilFormat(bits,0),
                        (int)GraphicsFormatUtility.GetDepthStencilFormat(bits,8)));
                data["depths"]=depths;
                var d=new RenderTextureDescriptor(16,16);
                data["defaultColor"]=(int)d.graphicsFormat;
            }
            return data;
        }
    }
}
