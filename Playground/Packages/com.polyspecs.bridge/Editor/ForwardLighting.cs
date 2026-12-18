using System;
using System.Linq;
using Newtonsoft.Json.Linq;
using UnityEngine;
using UnityEngine.Rendering;

namespace PolySpecs.Editor
{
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
                if(scripts.ReadsSkybox&&RenderSettings.skybox)
                    value["skybox"]=Reference(RenderSettings.skybox,scene.name+"/RenderSettings.skybox");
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
            if(!live&&!scripts.UsesAmbient&&!(Bundled&&(assets.forward||scripts.UsesFog||previewScenes.Count>0)))return;
            var active=UnityEngine.SceneManagement.SceneManager.GetActiveScene();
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
                report.Warn("PS441","RenderSettings","The Lens keeps the skybox material and reflection settings. The forward pass uses the exported ambient probe and reflection intensity. It does not render a sky background, bake a cubemap or trace indirect bounces.");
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
            if(Standalone&&assets.forward&&data["probes"]?["sky"]==null&&
                (RenderSettings.reflectionIntensity>0||scripts.UsesAmbient)&&
                (spatialPrograms.Values.Any(p=>p?.forward==true)||nodes.Any(n=>(n["parts"] as JArray)?.Any(p=>
                    (bool?)p["lit"]==true&&(bool?)p["noEnvironment"]!=true)==true))){
                var atlas=assets.SceneReflection(ReflectionProbe.defaultTexture as Cubemap);
                if(atlas!=null)data["forward"]["reflectionAtlas"]=atlas;
            }
            if(GraphicsSettings.lightsUseColorTemperature&&(live||lights.Any(n=>(bool?)n["light"]["useTemperature"]==true)||
                program.Contains("ColorTemperature")||program.Contains("colorTemperature"))){
                // Adaptively sample the Editor's color-temperature curve so
                // runtime changes do not need an engine-specific color model.
                var table=new JArray();
                void Include(int at,Color rgb)=>table.Add(new JArray(at,rgb.r,rgb.g,rgb.b));
                void Interval(int lo,Color a,int hi,Color b)
                {
                    int t=(lo+hi)/2;
                    if(t<=lo)return;
                    var mid=Mathf.CorrelatedColorTemperatureToRGB(t);
                    if(hi-lo<500&&(mid-Color.Lerp(a,b,(t-lo)/(float)(hi-lo))).maxColorComponent<.0005f&&
                        (Color.Lerp(a,b,(t-lo)/(float)(hi-lo))-mid).maxColorComponent<.0005f)return;
                    Interval(lo,a,t,mid);
                    Include(t,mid);
                    Interval(t,mid,hi,b);
                }
                var warm=Mathf.CorrelatedColorTemperatureToRGB(1000);
                var cool=Mathf.CorrelatedColorTemperatureToRGB(20000);
                Include(1000,warm);Interval(1000,warm,20000,cool);Include(20000,cool);
                data["forward"]["temperatures"]=table;
            }
            if(lights.Length>count)
                report.Warn("PS107","Lighting","Each 3D lit draw uses up to four active lights. Compare overlapping ranges and layer masks in Simulator.");
        }
    }
}
