using System;
using System.Linq;
using Newtonsoft.Json.Linq;
using UnityEngine;
using UnityEngine.Rendering;

namespace PolySpecs.Editor
{
    internal sealed partial class AssetCompiler
    {
        // Render the actual material in the source project's pipeline. The
        // camera has no scene geometry, audio, post effects or script callbacks.
        // A one-pixel gutter on every face lets the sampler cross a cube seam.
        internal JObject BakeSky(UnityEngine.SceneManagement.Scene scene,Material material)
        {
            if(!material||SystemInfo.graphicsDeviceType==GraphicsDeviceType.Null)return null;
            int span=Math.Min(258,limit/3),edge=span-2;
            var previous=RenderTexture.active;
            var target=RenderTexture.GetTemporary(span,span,24,RenderTextureFormat.ARGB32,RenderTextureReadWrite.sRGB);
            GameObject game=null;
            Texture2D sheet=null;
            try{
                sheet=new Texture2D(3*span,2*span,TextureFormat.RGB24,false);
                game=UnityEditor.EditorUtility.CreateGameObjectWithHideFlags("PolySpecs environment",HideFlags.HideAndDontSave,
                    typeof(Camera),typeof(Skybox));
                var view=game.GetComponent<Camera>();
                view.enabled=false;
                view.scene=scene;
                view.clearFlags=CameraClearFlags.Skybox;
                view.cullingMask=0;
                view.depthTextureMode=DepthTextureMode.None;
                view.allowHDR=false;view.allowMSAA=false;
                view.targetTexture=target;
                view.aspect=1;
                view.fieldOfView=2*Mathf.Rad2Deg*Mathf.Atan(span/(float)edge);
                game.GetComponent<Skybox>().material=material;
                var dirs=new[]{Vector3.right,Vector3.left,Vector3.up,Vector3.down,Vector3.forward,Vector3.back};
                for(int face=0;face<dirs.Length;face++){
                    var up=face==2?Vector3.back:face==3?Vector3.forward:Vector3.up;
                    view.transform.rotation=Quaternion.LookRotation(dirs[face],up);
                    view.Render();
                    RenderTexture.active=target;
                    sheet.ReadPixels(new Rect(0,0,span,span),face%3*span,face/3*span,false);
                }
                view.targetTexture=null;
                sheet.Apply(false);
                var bytes=sheet.EncodeToPNG();
                string key=Format.Hash(bytes).Substring(0,24);
                if(textures[key]==null){
                    textures[key]=Convert.ToBase64String(bytes);
                    report.assets["texture/Sky/"+key.Substring(0,8)]=bytes.Length;
                    report.textures++;
                }
                if(textureInfo[key]==null)textureInfo[key]=new JObject{
                    {"name",material.name},{"width",sheet.width},{"height",sheet.height},
                    {"sourceWidth",sheet.width},{"sourceHeight",sheet.height},
                    {"wrap",(int)TextureWrapMode.Clamp},{"filter",(int)FilterMode.Bilinear}};
                return new JObject{{"texture",key},{"span",span}};
            }finally{
                RenderTexture.active=previous;
                if(game)UnityEngine.Object.DestroyImmediate(game);
                if(sheet)UnityEngine.Object.DestroyImmediate(sheet);
                RenderTexture.ReleaseTemporary(target);
            }
        }
    }

    internal sealed partial class SceneCompiler
    {
        // Evaluate the public SH basis rather than depending on the layout
        // or normalization of Unity's packed per-draw shader parameters.
        // A quadratic on the unit sphere has nine independent coefficients.
        internal static JArray Probe(SphericalHarmonicsL2 source,float reflection)
        {
            var x=Vector3.right;var y=Vector3.up;var z=Vector3.forward;
            var samples=new[]{x,-x,y,-y,z,-z,(x+y).normalized,(x+z).normalized,(y+z).normalized};
            var c=new Color[samples.Length];
            source.Evaluate(samples,c);
            var u=(c[0]-c[1])*.5f;var v=(c[2]-c[3])*.5f;var w=(c[4]-c[5])*.5f;
            var xx=(c[0]+c[1])*.5f;var yy=(c[2]+c[3])*.5f;var zz=(c[4]+c[5])*.5f;
            var constant=(xx+yy)*.5f;var diff=(xx-yy)*.5f;
            float diagonal=Mathf.Sqrt(2);
            var xy=c[6]*2-xx-yy-(u+v)*diagonal;
            var xz=c[7]*2-xx-zz-(u+w)*diagonal;
            var yz=c[8]*2-yy-zz-(v+w)*diagonal;
            var result=new JArray();
            for(int i=0;i<3;i++)result.Add(new JArray(u[i],v[i],w[i],constant[i]));
            for(int i=0;i<3;i++)result.Add(new JArray(xy[i],xz[i],yz[i],diff[i]));
            var rest=zz-constant;
            result.Add(new JArray(rest.r,rest.g,rest.b,reflection));
            return result;
        }

        internal static object[] Harmonics(SphericalHarmonicsL2 probe)
        {
            var coefficients=new object[27];
            for(int i=0;i<27;i++)coefficients[i]=probe[i/9,i%9];
            return coefficients;
        }

        // Only the active scene supplies RenderSettings. Bind a preview's
        // lighting for the duration of the read, without activating the
        // preview or saving anything to either scene.
        JObject EnvironmentLights(UnityEngine.SceneManagement.Scene scene,bool preview)
        {
            bool restore=false;
            try{
                if(preview){
                    if(!UnityEditor.Unsupported.SetOverrideLightingSettings(scene))
                        throw new InvalidOperationException("Could not read scene lighting for "+scene.path);
                    restore=true;
                }
                var sh=RenderSettings.ambientProbe;
                if(RenderSettings.ambientMode==AmbientMode.Skybox){
                    float gain=Mathf.GammaToLinearSpace(RenderSettings.ambientIntensity);
                    if(gain!=0)sh*=1/gain;
                }
                // The getter may synthesize the brightest directional light.
                // Keep the serialized reference so a null slot stays dynamic.
                Light sun;
                using(var so=new UnityEditor.SerializedObject(UnityEditor.Unsupported.GetRenderSettings())){
                    var slot=so.FindProperty("m_Sun");
                    sun=slot==null?RenderSettings.sun:slot.objectReferenceValue as Light;
                }
                var value=new JObject{
                    {"ambientMode",(int)RenderSettings.ambientMode},
                    {"ambientSkyColor",Format.V(RenderSettings.ambientSkyColor)},
                    {"ambientGroundColor",Format.V(RenderSettings.ambientGroundColor)},
                    {"ambientEquatorColor",Format.V(RenderSettings.ambientEquatorColor)},
                    {"subtractiveShadowColor",Format.V(RenderSettings.subtractiveShadowColor)},
                    {"ambientIntensity",RenderSettings.ambientIntensity},
                    {"coefficients",new JArray(Harmonics(sh))},
                    {"sun",sun?Id(sun.transform):0},
                    {"reflectionIntensity",RenderSettings.reflectionIntensity},
                    {"reflectionBounces",RenderSettings.reflectionBounces},
                    {"defaultReflectionResolution",RenderSettings.defaultReflectionResolution},
                    {"defaultReflectionMode",(int)RenderSettings.defaultReflectionMode},
                    {"fog",FogSettings()}};
                if(Standalone&&data["hasDisplay"]!=null&&RenderSettings.skybox&&
                   scene.GetRootGameObjects().SelectMany(o=>o.GetComponentsInChildren<Camera>(true)).Any(c=>
                      !c.targetTexture&&c.targetDisplay==0&&(c.clearFlags==CameraClearFlags.Skybox||program.Contains("set_clearFlags")))){
                    try{
                        var sky=assets.BakeSky(scene,RenderSettings.skybox);
                        if(sky!=null){value["skyFaces"]=sky;data["skyLayer"]=true;}
                        else report.Warn("PS441",scene.name,"Bake the sky with a graphics device. This game screen uses the camera background color.");
                    }catch(Exception exception){
                        report.Warn("PS441",scene.name,"Using camera background color. Sky capture failed. "+exception.Message);
                    }
                }
                if(scripts.ReadsSkybox&&RenderSettings.skybox)
                    value["skybox"]=Reference(RenderSettings.skybox,scene.name+"/RenderSettings.skybox");
                if(Standalone){
                    LightmapResources(value,scene.path);
                    AmbientVolumes(value,scene);
                }
                return value;
            }finally{
                if(restore)UnityEditor.Unsupported.RestoreOverrideLightingSettings();
            }
        }

        static JObject FogSettings()=>new JObject{{"enabled",RenderSettings.fog},{"color",Format.V(RenderSettings.fogColor)},
            {"density",RenderSettings.fogDensity},{"start",RenderSettings.fogStartDistance},
            {"end",RenderSettings.fogEndDistance},{"mode",(int)RenderSettings.fogMode}};

        void CaptureLighting()
        {
            if(!live&&!scripts.UsesAmbient&&!(Standalone&&data["hasDisplay"]!=null)&&!(Bundled&&(assets.forward||scripts.UsesFog||previewScenes.Count>0)))return;
            var active=UnityEngine.SceneManagement.SceneManager.GetActiveScene();
            if(scripts.UsesLightProbes)data["volumeLighting"]=true;
            if(scripts.UsesLightmaps){
                data["lightmapAccess"]=true;
                atlasLighting=true;
            }
            var first=EnvironmentLights(active,false);
            data["illumination"]=first;
            bool fog=(bool)first["fog"]["enabled"];
            if(data["scenes"] is JArray entries)
            foreach(var scene in previewScenes){
                if(!sceneIndices.TryGetValue(scene,out var index))continue;
                var row=entries.FirstOrDefault(n=>(int)n["index"]==index);
                if(row==null)continue;
                var light=EnvironmentLights(scene,true);
                row["illumination"]=light;
                fog|=(bool)light["fog"]["enabled"];
            }
            if(fog)data["fog"]=first["fog"];
            if(scripts.ReadsSkybox||scripts.UsesReflectionOptions)
                report.Warn("PS441","RenderSettings","The game screen uses the baked environment. Changing its material properties or sun at runtime does not rebake the sky or trace indirect light.");
        }

        // Sample the installed Player's color model over the entire public
        // Kelvin range, independently of the scene's lighting setup. Refine
        // high-curvature sections including the transition to neutral white.
        internal static JArray ColorTemperatureSamples(bool lightingOnly=false)
        {
            var samples=new JArray();
            float end=lightingOnly?20000:40000;
            float tolerance=lightingOnly?0.0005f:2e-6f;
            float maxStep=lightingOnly?500:128;
            void Append(float k,Color c)=>samples.Add(new JArray(k,c.r,c.g,c.b,c.a));
            void Split(float lo,Color a,float hi,Color b)
            {
                float mid=lo+(hi-lo)*.5f;
                if(mid<=lo||mid>=hi){
                    Append(hi,b);
                    return;
                }
                var value=Mathf.CorrelatedColorTemperatureToRGB(mid);
                var error=Color.LerpUnclamped(a,b,.5f)-value;
                if(hi-lo<=maxStep&&Mathf.Abs(error.r)<tolerance&&Mathf.Abs(error.g)<tolerance&&
                    Mathf.Abs(error.b)<tolerance&&Mathf.Abs(error.a)<tolerance){
                    Append(hi,b);
                    return;
                }
                Split(lo,a,mid,value);
                Split(mid,value,hi,b);
            }
            var warm=Mathf.CorrelatedColorTemperatureToRGB(1000);
            Append(1000,warm);
            Split(1000,warm,end,Mathf.CorrelatedColorTemperatureToRGB(end));
            return samples;
        }

        void ForwardLighting(JArray nodes)
        {
            if(data["fog"]!=null||RenderSettings.fog||scripts.UsesFog||live){
                data["fog"]=FogSettings();
                if(!live)report.Warn("PS345","RenderSettings","Fog is evaluated on forward-lit surfaces in main-camera space. Custom, unlit, sprite and UI shaders keep their own color.");
            }
            if(!assets.forward&&!live&&!program.Contains("\"Shader\""))return;
            var lights=nodes.Where(n=>n["light"]!=null).ToArray();
            bool clones=lights.Any(n=>n["prefab"]!=null)||program.Contains("\"Instantiate\"");
            int count=live||scripts.Creates("Light")?4:Math.Min(4,clones&&lights.Length>0?4:lights.Length);
            data["forward"]=new JObject{
                {"limit",count},{"linear",QualitySettings.activeColorSpace==ColorSpace.Linear},
                {"linearIntensity",GraphicsSettings.lightsUseLinearIntensity},
                {"sky",Probe(RenderSettings.ambientProbe,RenderSettings.reflectionIntensity)}};
            if(atlasLighting)data["forward"]["baked"]=true;
            if(Standalone&&assets.forward&&data["probes"]?["sky"]==null&&
                (RenderSettings.reflectionIntensity>0||scripts.UsesAmbient)&&
                (spatialPrograms.Values.Any(p=>p?.forward==true)||nodes.Any(n=>(n["parts"] as JArray)?.Any(p=>
                    (bool?)p["lit"]==true&&(bool?)p["noEnvironment"]!=true)==true))){
                var atlas=assets.SceneReflection(ReflectionProbe.defaultTexture as Cubemap);
                if(atlas!=null)data["forward"]["reflectionAtlas"]=atlas;
            }
            if(GraphicsSettings.lightsUseColorTemperature&&(live||lights.Any(n=>(bool?)n["light"]["useTemperature"]==true)||
                program.Contains("ColorTemperature")||program.Contains("colorTemperature"))){
                // Share a single table with Mathf. Projects using just
                // Light.colorTemperature only pay for its smaller range.
                var table=data["colorTemperatures"] as JArray??ColorTemperatureSamples(true);
                data.Remove("colorTemperatures");
                data["forward"]["temperatures"]=table;
            }
            if(lights.Length>count)
                report.Warn("PS107","Lighting","Each 3D lit draw uses up to four active lights. Compare overlapping ranges and layer masks in Simulator.");
        }
    }
}
