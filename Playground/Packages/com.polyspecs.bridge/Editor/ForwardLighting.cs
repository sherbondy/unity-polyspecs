using System;
using System.Linq;
using Newtonsoft.Json.Linq;
using UnityEngine;
using UnityEngine.Rendering;

namespace PolySpecs.Editor
{
    internal sealed partial class AssetCompiler
    {
        // Project the same six images used to draw the environment.
        // Weight a cube texel by its solid angle. Calibrating L0 with
        // a white sky preserves unit energy regardless of resolution.
        static JArray SkyIrradiance(Texture2D sheet,int span,Vector3[] directions)
        {
            var pixels=sheet.GetPixels32();
            var probe=new SphericalHarmonicsL2();
            var unit=new SphericalHarmonicsL2();
            int edge=span-2, samples=Math.Min(32,edge);
            for(int face=0;face<6;face++){
                var up=face==2?Vector3.back:face==3?Vector3.forward:Vector3.up;
                var orientation=Quaternion.LookRotation(directions[face],up);
                for(int y=0;y<samples;y++)for(int x=0;x<samples;x++){
                    float u=(x+.5f)/samples,v=(y+.5f)/samples;
                    int i=(face%3)*span+1+(int)(u*edge),j=(face/3)*span+1+(int)(v*edge);
                    var ray=new Vector3(u*2-1,v*2-1,1);
                    float weight=1/(ray.sqrMagnitude*ray.magnitude);
                    Color radiance=pixels[j*sheet.width+i];
                    Vector3 direction=orientation*ray.normalized;
                    probe.AddDirectionalLight(direction,radiance.linear,weight);
                    unit.AddDirectionalLight(direction,Color.white,weight);
                }
            }
            if(unit[0,0]>0)probe*=1/unit[0,0];
            return new JArray(SceneCompiler.Harmonics(probe));
        }

        internal System.Collections.Generic.KeyValuePair<Material,int>[] SkyMaterials()
        {
            return materialIds.Where(p=>p.Key&&p.Key.shader&&
                p.Key.shader.name.StartsWith("Skybox/",StringComparison.Ordinal)).ToArray();
        }

        // Render the actual material in the source project's pipeline. The
        // camera has no scene geometry, audio, post effects or script callbacks.
        // A one-pixel gutter on every face lets the sampler cross a cube seam.
        internal JObject BakeSky(UnityEngine.SceneManagement.Scene scene,Material material,bool irradiance,bool visible)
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
                var result=new JObject{{"span",span}};
                if(material.HasProperty("_Rotation"))result["rotation"]=material.GetFloat("_Rotation");
                if(material.HasProperty("_Exposure"))result["exposure"]=material.GetFloat("_Exposure");
                if(material.HasProperty("_Tint"))result["tint"]=Format.V(material.GetColor("_Tint"));
                if(irradiance)result["probe"]=SkyIrradiance(sheet,span,dirs);
                if(!visible)return result;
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
                result["texture"]=key;
                return result;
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

        // Scene settings and Camera overrides can name the same material.
        // Capture each authored sky once per scene, including alternatives
        // reachable through script fields, Resources and prefab references.
        void AddSkies(UnityEngine.SceneManagement.Scene scene,JObject value)
        {
            var sky=RenderSettings.skybox;
            var bindings=scripts.ReadsSkybox||scripts.RefreshEnvironment||skyComponents;
            if(bindings&&sky)value["skybox"]=Reference(sky,scene.name+"/RenderSettings.skybox");
            if(!Standalone)return;
            bool visible=data["hasDisplay"]!=null&&(bindings||
                scene.GetRootGameObjects().SelectMany(o=>o.GetComponentsInChildren<Camera>(true)).Any(c=>
                    c.clearFlags==CameraClearFlags.Skybox||program.Contains("set_clearFlags")));
            if(!visible&&!scripts.RefreshEnvironment)return;
            var skies=new JObject();
            JObject Capture(Material material)
            {
                try{
                    var faces=assets.BakeSky(scene,material,scripts.RefreshEnvironment,visible);
                    if(faces!=null&&visible)data["skyLayer"]=true;
                    if(faces==null)report.Warn("PS441",scene.name,"Use a graphics device to capture "+material.name+". Preview falls back to the camera background.");
                    return faces;
                }catch(Exception exception){
                    report.Warn("PS441",material.name,"Sky capture failed. "+exception.Message);
                    return null;
                }
            }
            if(sky){
                var faces=Capture(sky);
                if(faces!=null){
                    int? code=(int?)value["skybox"]?["$material"]?["materialId"];
                    if(code.HasValue)skies[code.Value.ToString()]=faces;
                    else value["skyFaces"]=faces;
                }
            }
            if(bindings)foreach(var pair in assets.SkyMaterials()){
                if(pair.Key==sky)continue;
                var faces=Capture(pair.Key);
                if(faces!=null)skies[pair.Value.ToString()]=faces;
            }
            if(skies.Count!=0)value["skies"]=skies;
        }
        bool skyComponents;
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
                    {"haloStrength",RenderSettings.haloStrength},{"flareStrength",RenderSettings.flareStrength},
                    {"flareFadeSpeed",RenderSettings.flareFadeSpeed},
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
                AddSkies(scene,value);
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
            if(!live&&!scripts.UsesAmbient&&!skyComponents&&!(Standalone&&data["hasDisplay"]!=null)&&!(Bundled&&(assets.forward||scripts.UsesFog||previewScenes.Count>0)))return;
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
            if(scripts.ReadsSkybox||scripts.UsesReflectionOptions||skyComponents)
                report.Warn("PS441","RenderSettings","Assign exported sky materials. UpdateEnvironment projects the captured sky into diffuse lighting. The capture limits HDR range. Changing the sun, shader, texture or procedural sky does not rebake it or update specular probes.");
            if(scripts.ReviewFlares)
                report.Warn("PS498","RenderSettings","Flare and halo settings retain their values. The Lens does not draw Unity legacy flares or halos.");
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

        // Capture authored values independently of the object transform. The
        // engine uses the same keys for dynamically added and cloned lights.
        void CaptureLight(JObject node,Light light)
        {
            var data=new JObject{{"type",light.type.ToString()},{"color",Format.V(light.color)},{"intensity",light.intensity},
                {"range",light.range},{"enabled",light.enabled},{"angle",light.spotAngle},{"inner",light.innerSpotAngle},
                {"mask",light.cullingMask},{"shadows",(int)light.shadows},{"shadowStrength",light.shadowStrength},
                {"shadowNearPlane",light.shadowNearPlane},{"shadowBias",light.shadowBias},{"shadowNormalBias",light.shadowNormalBias},
                {"shadowResolution",(int)light.shadowResolution},{"shadowCustomResolution",light.shadowCustomResolution},
                {"bounce",light.bounceIntensity},{"temperature",light.colorTemperature},{"useTemperature",light.useColorTemperature},
                {"renderMode",(int)light.renderMode},{"renderingLayerMask",light.renderingLayerMask},
                {"lightShadowCasterMode",(int)light.lightShadowCasterMode},{"forceVisible",light.forceVisible},
                {"useViewFrustumForShadowCasterCull",light.useViewFrustumForShadowCasterCull},
                {"useBoundingSphereOverride",light.useBoundingSphereOverride},{"useShadowMatrixOverride",light.useShadowMatrixOverride},
                {"areaSize",Format.V(light.areaSize)},{"lightUnit",(int)light.lightUnit},
                {"luxAtDistance",light.luxAtDistance},{"enableSpotReflector",light.enableSpotReflector}};
#if UNITY_6000_7_OR_NEWER
            data["shapeRadius"]=light.shapeRadius;
            data["cookieSize2D"]=Format.V(light.cookieSize2D);
#else
#pragma warning disable CS0618
            data["shapeRadius"]=light.shadowRadius;
            data["cookieSize2D"]=new JArray(light.cookieSize,light.cookieSize);
#pragma warning restore CS0618
#endif
            if(light.cookie)data["cookie"]=assets.CookieId(light.cookie);
            var sphere=light.boundingSphereOverride;
            if(sphere!=Vector4.zero)data["boundingSphereOverride"]=new JArray(sphere.x,sphere.y,sphere.z,sphere.w);
            var matrix=light.shadowMatrixOverride;
            if(!matrix.isIdentity)data["shadowMatrixOverride"]=new JArray(Enumerable.Range(0,16).Select(i=>matrix[i]));
            var distances=light.layerShadowCullDistances;
            if(distances!=null&&distances.Any(d=>d!=0))data["layerShadowCullDistances"]=new JArray(distances);
            var bake=light.bakingOutput;
            data["bakingOutput"]=new JObject{{"probeOcclusionLightIndex",bake.probeOcclusionLightIndex},
                {"occlusionMaskChannel",bake.occlusionMaskChannel},{"lightmapBakeType",(int)bake.lightmapBakeType},
                {"mixedLightingMode",(int)bake.mixedLightingMode},{"isBaked",bake.isBaked?1:0}};
            var extra=light.GetComponent("UniversalAdditionalLightData");
            if(extra){
                if(PropertyOrField(extra,"lightCookieSize") is Vector2 size)data["urpCookieSize"]=Format.V(size);
                if(PropertyOrField(extra,"lightCookieOffset") is Vector2 offset)data["urpCookieOffset"]=Format.V(offset);
                if(PropertyOrField(extra,"customShadowLayers") is true){
                    var layers=PropertyOrField(extra,"renderingLayers");
                    if(layers!=null&&PropertyOrField(layers,"value") is uint value)data["lightingLayers"]=value;
                }
            }
            if(light.flare)report.Warn("PS496",light.name,"The Lens does not draw the built-in Flare asset. Use a billboard or a bright material for the halo.");
            node["light"]=data;
        }

        void ForwardLighting(JArray nodes)
        {
            if(data["fog"]!=null||RenderSettings.fog||scripts.UsesFog||live){
                data["fog"]=FogSettings();
                if(!live)report.Warn("PS345","RenderSettings","Fog is evaluated on forward-lit surfaces in main-camera space. Custom, unlit, sprite and UI shaders keep their own color.");
            }
            var pipeline=GraphicsSettings.currentRenderPipeline;
            if(data["host"]?["quality"]==null&&(data["sceneShadows"]!=null||assets.forward||live||program.Contains("\"Shader\""))){
                var lighting=new JObject();
                if(pipeline)CaptureLightSettings(pipeline,lighting);
                else{
                    lighting["pixelLightCount"]=QualitySettings.pixelLightCount;
                    if(QualitySettings.shadows==ShadowQuality.HardOnly)lighting["supportsSoftShadows"]=false;
                }
                if(lighting.Count!=0)data["lighting"]=lighting;
            }
            if(!assets.forward&&!live&&!program.Contains("\"Shader\""))return;
            var lights=nodes.Where(n=>n["light"]!=null).ToArray();
            bool clones=lights.Any(n=>n["prefab"]!=null)||program.Contains("\"Instantiate\"");
            // Forward can use one main and eight additional lights. Specialize
            // smaller scenes to the number that can actually be active.
            const int maximum=9,projectors=4;
            bool dynamicLights=scripts.Creates("Light")||clones&&lights.Length>0;
            int count=live?4:dynamicLights?maximum:Math.Min(maximum,lights.Length);
            data["forward"]=new JObject{
                {"limit",count},{"linear",QualitySettings.activeColorSpace==ColorSpace.Linear},
                {"linearIntensity",GraphicsSettings.lightsUseLinearIntensity},
                {"sky",Probe(RenderSettings.ambientProbe,RenderSettings.reflectionIntensity)}};
            if(pipeline)data["forward"]["pipeline"]=true;
            // Each active cookie uses one sampler. With fixed lights only
            // allocate as many slots as an actual draw could require.
            int cookies=lights.Count(n=>n["light"]["cookie"]!=null);
            if(count>0&&(scripts.UsesLightCookies||cookies>0||live)&&
               (scripts.UsesQuality||!pipeline||PropertyOrField(pipeline,"supportsLightCookies") is not false))
                data["forward"]["cookies"]=Math.Min(projectors,live||clones||scripts.UsesLightCookies?count:Math.Min(count,cookies));
            if(cookies>projectors||cookies!=0&&clones||scripts.UsesLightCookies&&count>projectors)
                report.Warn("PS501","Light cookies","Each lit surface can sample four cookie projectors at once. Check coverage where several masked lights overlap.");
            if(pipeline&&PropertyOrField(pipeline,"useRenderingLayers") is true)data["forward"]["layers"]=true;
            if(count>0&&pipeline&&PropertyOrField(pipeline,"mainLightRenderingMode")!=null)
                report.Warn("PS500","URP lighting","The Lens uses a forward surface shader and the primary camera's rendering path. Per-vertex lights contribute diffuse lighting in that pass. Deferred and clustered projects use the same forward approximation.");
            if(data["post"]?["fixedExposure"]!=null)data["forward"]["fixedExposure"]=true;
            if(atlasLighting)data["forward"]["baked"]=true;
            if(Standalone&&assets.forward&&data["probes"]?["sky"]==null&&
                (RenderSettings.reflectionIntensity>0||scripts.UsesAmbient)&&
                (spatialPrograms.Values.Any(p=>p?.forward==true)||nodes.Any(n=>(n["parts"] as JArray)?.Any(p=>
                    (bool?)p["lit"]==true&&(bool?)p["noEnvironment"]!=true)==true))){
                var atlas=assets.SceneReflection(ReflectionProbe.defaultTexture as Cubemap);
                if(atlas!=null)data["forward"]["reflectionAtlas"]=atlas;
            }
            if((GraphicsSettings.lightsUseColorTemperature||scripts.UsesGraphics||pipeline)&&(live||lights.Any(n=>(bool?)n["light"]["useTemperature"]==true)||
                program.Contains("ColorTemperature")||program.Contains("colorTemperature"))){
                // Share a single table with Mathf. Projects using just
                // Light.colorTemperature only pay for its smaller range.
                var table=data["colorTemperatures"] as JArray??ColorTemperatureSamples(true);
                data.Remove("colorTemperatures");
                data["forward"]["temperatures"]=table;
                data["forward"]["useTemperature"]=GraphicsSettings.lightsUseColorTemperature;
            }
            if(lights.Length>count||dynamicLights)
                report.Warn("PS107","Lighting","Each 3D lit draw uses up to "+count+" active lights. Compare overlapping ranges and layer masks in Simulator.");
        }
    }
}
