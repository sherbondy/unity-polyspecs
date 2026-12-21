using System;
using System.IO;
using System.Linq;
using System.Text;
using System.Text.RegularExpressions;
using Newtonsoft.Json.Linq;
using UnityEngine;
using UnityEngine.Rendering;

namespace PolySpecs.Editor
{
    internal sealed partial class SceneCompiler
    {
        // URP is optional. Read the active renderer instance, including the
        // pass event clamped in Create(), rather than assuming a default asset.
        JObject RenderObjectsPass(ScriptableObject feature,string path)
        {
            var settings=PropertyOrField(feature,"settings");
            var filter=PropertyOrField(settings,"filterSettings");
            if(filter==null)throw new NotSupportedException("URP Render Objects needs filter settings.");
            int Value(object source,string name,int fallback)=>Convert.ToInt32(PropertyOrField(source,name)??fallback);
            int mask=ReadMember(filter,"LayerMask",(LayerMask)(-1)).value;
            if(mask==0)return null;
            var shaderTags=ReadMember<string[]>(filter,"PassNames",null);
            var pass=new JObject{
                {"objectPass",feature.name},
                {"event",Math.Max(150,Value(settings,"Event",300))},
                {"layers",mask},{"transparent",Value(filter,"RenderQueueType",0)==1},
                {"tags",new JArray(shaderTags!=null&&shaderTags.Length>0?shaderTags:
                    new[]{"SRPDefaultUnlit","UniversalForward","UniversalForwardOnly"})}
            };
            int mode=Value(settings,"overrideMode",1);
            if(mode==1&&PropertyOrField(settings,"overrideMaterial") is Material mat&&mat){
                if(ReadMember(settings,"overrideMaterialPassIndex",0)!=0)
                    throw new NotSupportedException("Render Objects requires material pass zero.");
                CaptureMaterialReference(mat,path);
                pass["material"]=assets.Surface(mat,path);
            }else if(mode==2&&PropertyOrField(settings,"overrideShader") is Shader shader&&shader){
                if(ReadMember(settings,"overrideShaderPassIndex",0)!=0)
                    throw new NotSupportedException("Render Objects requires shader pass zero.");
                CaptureShaderReference(shader,path);
                pass["shader"]=shader.name;
            }else if(mode<0||mode>2)throw new NotSupportedException("Unknown Render Objects override mode.");
            var camera=PropertyOrField(settings,"cameraSettings");
            if(ReadMember(camera,"overrideCamera",false)){
                var offset=ReadMember(camera,"offset",Vector4.zero);
                pass["view"]=new JObject{
                    {"fov",ReadMember(camera,"cameraFieldOfView",60f)},
                    {"offset",new JArray(offset.x,offset.y,offset.z,offset.w)},
                    {"restore",ReadMember(camera,"restoreCamera",true)}
                };
            }
            int flags=0;
            var state=new JObject();
            if(ReadMember(settings,"overrideDepthState",false)){
                flags|=4;
                state["depthState"]=new JObject{
                    {"compareFunction",Value(settings,"depthCompareFunction",4)},
                    {"writeEnabled",ReadMember(settings,"enableWrite",true)}
                };
            }
            var stencil=PropertyOrField(settings,"stencilSettings");
            if(ReadMember(stencil,"overrideStencilState",false)){
                flags|=8;
                var ops=new JObject{
                    {"enabled",true},{"readMask",Value(stencil,"stencilReadMask",255)},
                    {"writeMask",Value(stencil,"stencilWriteMask",255)}
                };
                foreach(var face in new[]{"Front","Back"}){
                    ops["compareFunction"+face]=Value(stencil,"stencilCompareFunction",8);
                    foreach(var name in new[]{"passOperation","failOperation","zFailOperation"})
                        ops[name+face]=Value(stencil,name,0);
                }
                state["stencilState"]=ops;
                state["stencilReference"]=Value(stencil,"stencilReference",0);
            }
            if(flags!=0){state["mask"]=flags;pass["state"]=state;}
            scripts.EnableObjectPass(flags!=0||mode==2);
            return pass;
        }
    }

    internal sealed partial class ScriptCompiler
    {
        internal void EnableObjectPass(bool state)
        {
            EnableFeatures();
            UsesRendererLists=UsesShaderInfo=true;
            if(state)UsesRenderState=true;
        }
    }

    public static partial class LensBuild
    {
        // Pass.depthTest toggles the test. The comparison is baked into the
        // Lens material. Share the shader and its textures across comparisons.
        static void DepthMaterials(string assets,StringBuilder inputs,JArray needed)
        {
            var stage=Path.Combine(assets,"Stage.scene");
            var body=File.ReadAllText(stage);
            var slots=Regex.Matches(body,@"(?m)^      (\w+): !<reference\.Material> ([0-9A-Fa-f-]+)\r?$")
                .Cast<Match>().ToDictionary(m=>m.Groups[2].Value,m=>m.Groups[1].Value);
            var appended=new StringBuilder();
            var tests=new[]{(2,"Less"),(3,"Equal"),(5,"Greater"),(6,"NotEqual"),(7,"GreaterEqual")};
            if(needed!=null){
                var used=needed.Values<int>().ToArray();
                tests=tests.Where(t=>used.Contains(t.Item1)).ToArray();
                if(tests.Length==0)return;
            }
            int counter=0;
            foreach(string file in Directory.GetFiles(assets,"*.mat").OrderBy(p=>p,StringComparer.Ordinal)){
                var material=File.ReadAllText(file);
                var id=Regex.Match(material,@"^- !<Material/([0-9A-Fa-f-]+)>").Groups[1].Value;
                if(!slots.TryGetValue(id,out string key))continue;
                if(!(key=="flat"||key=="decal"||key=="surface"||key=="painted"||key=="mapped"||
                     key=="mappedNormal"||key=="paintedLayer"||key=="mappedLayer"||key=="mappedNormalLayer"||
                     key=="vertex"||Regex.IsMatch(key,@"^sg\d+$")))continue;
                var meta=File.ReadAllText(file+".meta");
                var importer=Regex.Match(meta,@"^- !<AssetImportMetadata/([0-9A-Fa-f-]+)>").Groups[1].Value;
                var pass=Regex.Match(material,@"!<PassInfo/([0-9A-Fa-f-]+)>").Groups[1].Value;
                if(importer.Length!=36||pass.Length!=36||!material.Contains("DepthFunction: LessEqual"))
                    throw new InvalidDataException("Unexpected Lens depth state for "+key);
                string NextId()=>"de671ed0-0da7-4d39-80a2-"+(++counter).ToString("x12");
                foreach(var (op,name) in tests){
                    string slot=key+"Depth"+op,target=Path.Combine(assets,slot+".mat"),value=NextId();
                    File.WriteAllText(target,material.Replace(id,value).Replace(pass,NextId())
                        .Replace("DepthFunction: LessEqual","DepthFunction: "+name));
                    File.WriteAllText(target+".meta",meta.Replace(id,value).Replace(importer,NextId()));
                    inputs.AppendLine("// @input Asset.Material "+slot);
                    appended.AppendLine("      "+slot+": !<reference.Material> "+value);
                }
            }
            File.WriteAllText(stage,body.Replace("  ScriptTypes:",appended.ToString()+"  ScriptTypes:"));
        }
    }
}
