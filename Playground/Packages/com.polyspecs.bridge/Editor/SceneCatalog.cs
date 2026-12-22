using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using Newtonsoft.Json.Linq;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine;
using UnityEngine.SceneManagement;
using static PolySpecs.Editor.Format;

namespace PolySpecs.Editor
{
    internal sealed partial class SceneCompiler
    {
        readonly List<Scene> previewScenes=new List<Scene>();
        readonly Dictionary<Scene,int> sceneIndices=new Dictionary<Scene,int>();
        readonly Dictionary<Scene,Camera> sceneCameras=new Dictionary<Scene,Camera>();
        readonly JArray catalog=new JArray();
        int enabledCount;
        readonly HashSet<Scene> addressScenes=new HashSet<Scene>();
        // Each preview scene holds a Unity editor resource until compilation
        // finishes. The node budget and final signed package size apply
        // independently to the entire catalog.
        const int MaxAdditionalScenes=256;
        bool Bundled=>options.includeBuildScenes||options.additionalScenes?.Length>0||addressScenes.Count>0;

        internal void Capture()
        {
            try{CaptureLoaded();}
            finally{
                if(skeletonScene.IsValid())EditorSceneManager.ClosePreviewScene(skeletonScene);
                ReleaseLayouts();
                // Never change the user's active scene or close a scene they
                // opened. Changes in the private copies are never saved.
                for(int i=previewScenes.Count-1;i>=0;i--)
                    if(previewScenes[i].IsValid())EditorSceneManager.ClosePreviewScene(previewScenes[i]);
                previewScenes.Clear();
                previewGlobals.Clear();
            }
        }
        void CollectScenes(Scene active)
        {
            var paths=EditorBuildSettings.scenes.Where(item=>item.enabled).Select(item=>item.path).ToList();
            enabledCount=paths.Count;
            var first=paths.IndexOf(active.path);
            if(first<0)first=Bundled?paths.Count:Math.Max(0,active.buildIndex);
            sceneIndices[active]=first;
            sceneCameras[active]=camera;
            if(!Bundled)return;
            if(!Standalone||EditorApplication.isPlayingOrWillChangePlaymode){
                report.Error("PS227",active.name,"Compile additional scenes in Edit Mode with a standalone build.");return;
            }
            var requested=(options.includeBuildScenes?paths.ToArray():Array.Empty<string>())
                .Concat(options.additionalScenes??Array.Empty<string>()).Distinct(StringComparer.Ordinal).ToArray();
            if(requested.Length>MaxAdditionalScenes){report.Error("PS227",active.name,$"Split the build into at most {MaxAdditionalScenes} additional scenes.");return;}
            int next=Math.Max(paths.Count,first+1);
            foreach(var path in requested)
            {
                if(path==active.path&&!string.IsNullOrEmpty(path))continue;
                int index=paths.IndexOf(path);
                try{OpenLevel(path,index<0?next++:index,false);}
                catch(NotSupportedException e){report.Error("PS227",path??"Scene",e.Message);}
            }
        }

        // A serialized AssetReference or reachable call can discover a level
        // while the compiler is walking a different scene or nested prefab.
        // Capture the destination once, even when several keys reach it.
        int IncludeAddressScene(string path)
        {
            foreach(var pair in sceneIndices)if(pair.Key.path==path)return pair.Value;
            if(!Standalone||EditorApplication.isPlayingOrWillChangePlaymode)
                throw new NotSupportedException("Compile Addressables scenes in Edit Mode with a standalone build.");
            int index=Math.Max(enabledCount,sceneIndices.Values.Max()+1);
            OpenLevel(path,index,true);
            scripts.SliceSceneLoads=true;
            return index;
        }

        // Catalog scenes are read for serialization. They are never drawn
        // into an Editor view. Reserving one visibility bit per level exhausts
        // Unity's scene culling masks before a large catalog can be read.
        // Keep the public one-argument path on Editors without this overload.
        static Func<string,bool,Scene> FindPreviewLoader()
        {
            var load=typeof(EditorSceneManager).GetMethod(nameof(EditorSceneManager.OpenPreviewScene),
                System.Reflection.BindingFlags.Static|System.Reflection.BindingFlags.Public|
                System.Reflection.BindingFlags.NonPublic,null,new[]{typeof(string),typeof(bool)},null);
            if(load==null||load.ReturnType!=typeof(Scene)||
               load.GetParameters()[1].Name!="allocateSceneCullingMask")return null;
            return (Func<string,bool,Scene>)load.CreateDelegate(typeof(Func<string,bool,Scene>));
        }
        static readonly Func<string,bool,Scene> previewLoader=FindPreviewLoader();
        internal static Scene ReadCatalogScene(string path)=>previewLoader!=null?
            previewLoader(path,false):EditorSceneManager.OpenPreviewScene(path);

        void OpenLevel(string path,int index,bool addressOnly)
        {
            if(string.IsNullOrWhiteSpace(path)||!path.StartsWith("Assets/",StringComparison.Ordinal)||
               path.Contains("\\")||path.Split('/').Any(k=>k==""||k=="."||k=="..")||
               !path.EndsWith(".unity",StringComparison.OrdinalIgnoreCase)||!AssetDatabase.LoadAssetAtPath<SceneAsset>(path))
                throw new NotSupportedException("Provide a Unity scene under Assets/ that exists in this project.");
            if(previewScenes.Count>=MaxAdditionalScenes)
                throw new NotSupportedException($"Split the build into at most {MaxAdditionalScenes} additional scenes, including Addressables.");
            var open=SceneManager.GetSceneByPath(path);
            if(open.IsValid()&&open.isDirty)
                throw new NotSupportedException("Save the other open scene before including its on-disk copy.");
            var scene=ReadCatalogScene(path);
            previewScenes.Add(scene);
            if(!scene.IsValid()||!scene.isLoaded)
                throw new NotSupportedException("Could not open this scene for measurement.");
            sceneIndices[scene]=index;
            if(addressOnly)addressScenes.Add(scene);
            var roots=scene.GetRootGameObjects();
            IsolatePreviewGlobals(roots);
            foreach(var root in roots)Visit(root.transform);
            var cameras=roots.SelectMany(g=>g.GetComponentsInChildren<Camera>(true)).Where(c=>c.isActiveAndEnabled)
                .OrderByDescending(c=>!c.targetTexture).ThenByDescending(c=>c.CompareTag("MainCamera")).ThenByDescending(c=>c.depth);
            sceneCameras[scene]=cameras.FirstOrDefault();
        }
        // A camera filling half the height reports twice the display
        // aspect. Only the projection uses that ratio, never the panel,
        // screen layout or input. Preserve an explicitly authored lens.
        float ProjectionAspect(Camera camera,PolyVolume spatial)
        {
            if(spatial||camera.targetTexture||!options.gameView&&!camera.orthographic&&
               !(camera.TryGetComponent<PolyScreen>(out var panel)&&panel.isActiveAndEnabled))return camera.aspect;
            var rect=camera.rect;
            if(rect.width<=0||rect.height<=0)return camera.aspect;
            if(camera.pixelRect.height>0&&Mathf.Abs(camera.aspect-camera.pixelRect.width/camera.pixelRect.height)>.0001f)
                return camera.aspect;
            return ScreenAspect(camera,spatial)*rect.width/rect.height;
        }
        float ScreenAspect(Camera source,PolyVolume spatial=null)
        {
            float fallback=source?source.aspect:1.5f;
            if(spatial||source&&source.targetTexture)return fallback;
            if(source&&!source.orthographic&&!options.gameView&&
                !(source.TryGetComponent<PolyScreen>(out var explicitScreen)&&explicitScreen.isActiveAndEnabled))return fallback;
            if(options.displayAspect>0)return options.displayAspect;
            if(source&&source.TryGetComponent<PolyScreen>(out var panel)&&panel.isActiveAndEnabled&&
               float.IsFinite(panel.aspectRatio)&&panel.aspectRatio>=.1f&&panel.aspectRatio<=10)return panel.aspectRatio;
            // Batch Editor cameras inherit a placeholder Game view. Preserve an
            // explicit camera ratio, otherwise use the project's player shape.
            var view=Screen.width/(float)Mathf.Max(1,Screen.height);
            if(source){
                var rect=source.rect;
                if(rect.width!=1||rect.height!=1)fallback=view;
                else if(Mathf.Abs(fallback-view)>.001f)return fallback;
            }
            if(!source&&!options.gameView&&!sceneCameras.Values.Any(cam=>cam&&cam.orthographic))return fallback;
            int w=PlayerSettings.defaultScreenWidth,h=PlayerSettings.defaultScreenHeight;
            return w>0&&h>0?Mathf.Clamp(w/(float)h,.1f,10f):fallback;
        }
        // Unity's nominal 50 Hz step can be 0.0199999921 seconds. Replacing
        // it with 0.02 advances exact-threshold timers by a tick. Preserve
        // even the last float bit unless the volume explicitly changes Hz.
        internal static double FixedStep(float authoredStep,int? frequency)
        {
            if(!frequency.HasValue)return authoredStep;
            float requestedStep=1f/frequency.Value;
            return Mathf.Approximately(requestedStep,authoredStep)?authoredStep:requestedStep;
        }

        internal void Placement(JObject entry,Scene scene,PolyVolume volume,Camera camera)
        {
            if(volume&&(!float.IsFinite(volume.centimetersPerUnit)||volume.centimetersPerUnit<=0||volume.ticksPerSecond<15||volume.ticksPerSecond>120))
                report.Error("PS005",volume.name,"Choose positive physical scale and 15–120 simulation ticks per second.");
            if(!camera&&!options.gameView)report.Warn("PS002",scene.name,"No camera. Default placement is two meters ahead when active. Loading additively keeps the current view.");
            var panel=camera?camera.GetComponent<PolyScreen>():null;
            if(panel&&!panel.isActiveAndEnabled)panel=null;
            if(panel){
                if(volume||camera.targetTexture)
                    report.Error("PS001",camera.name,"Use PolyScreen on the main game camera without PolyVolume or a target texture.");
                if(!float.IsFinite(panel.aspectRatio)||panel.aspectRatio<.1f||panel.aspectRatio>10)
                    report.Error("PS311",camera.name,"PolyScreen aspect ratio must be in the range 0.1–10.");
                if(!float.IsFinite(panel.widthMeters)||panel.widthMeters!=0&&(panel.widthMeters<.1f||panel.widthMeters>3)||
                   !float.IsFinite(panel.distanceMeters)||panel.distanceMeters<.25f||panel.distanceMeters>5)
                    report.Error("PS314",camera.name,"Use a distance from 0.25 to 5 m. Set width to 0 for automatic sizing or use 0.1 to 3 m on PolyScreen.");
            }
            bool align=camera&&(!volume||volume.alignCamera);
            float scale=volume?volume.centimetersPerUnit:100;
            var origin=align?camera.transform.position:new Vector3(0,0,-200/scale);
            var rotation=align?camera.transform.rotation:Quaternion.identity;
            bool onScreen=!volume&&(panel||options.gameView);
            if(onScreen||camera&&camera.orthographic&&align)
            {
                if(!volume){
                    // Preserve the Unity camera's view. The board has its own
                    // physical size, independent of the level extents.
                    entry["display"]=true;
                    data["hasDisplay"]=true;
                    if(data["xr"]==null)data["xr"]=new JObject{{"hands",true}};
                    float distance=options.screenDistance>0?options.screenDistance:panel?panel.distanceMeters:0;
                    float width=options.screenWidth>0?options.screenWidth:panel?panel.widthMeters:0;
                    if(distance>0&&float.IsFinite(distance))entry["screenDistance"]=distance*100;
                    if(width>0&&float.IsFinite(width)){
                        entry["screenWidth"]=width*100;
                        float aspect=ScreenAspect(camera);
                        float span=Mathf.Min(.60f,.52f*aspect)*Mathf.Min(1,(distance>0?distance:1.12f)/1.12f);
                        if(width>span*1.02f)
                            report.Warn("PS318",camera?camera.name:scene.name,"The authored panel extends beyond the automatic fit. Check all four corners in Simulator. Set both PolyScreen and build width to 0 to fit the distance and aspect.");
                    }
                    if(options.transparentScreen||panel&&panel.transparentScreen)entry["transparentScreen"]=true;
                    if(!options.screenPoke||panel&&!panel.allowPoke)entry["screenPoke"]=false;
                    if(panel&&panel.pointerOnly&&options.screenControls==ScreenControls.Adaptive)entry["pointerOnly"]=true;
                    if(!onScreen)report.Warn("PS003",camera.name,"Orthographic camera rendered on a spatial screen. Add PolyScreen to author its size or PolyVolume for room placement.");
                }else{
                    float target=Mathf.Max(.01f,camera.orthographicSize)*3;
                    origin=camera.transform.position+camera.transform.forward*(Mathf.Abs(Vector3.Dot(camera.transform.forward,-camera.transform.position))-target);
                    report.Warn("PS003",camera.name,"PolyVolume places orthographic content directly in perspective space.");
                }
            }
            if(align&&!volume&&!onScreen&&!camera.orthographic&&!live){
                float closest=float.PositiveInfinity;
                foreach(var root in scene.GetRootGameObjects())
                    foreach(var renderer in root.GetComponentsInChildren<Renderer>()){
                        if(!renderer.enabled)continue;
                        var box=renderer.bounds;
                        var p=camera.transform.InverseTransformPoint(box.center);
                        if(p.z<=0)continue;
                        closest=Mathf.Min(closest,p.z-box.extents.magnitude);
                    }
                if(float.IsFinite(closest)&&closest>95){
                    scale=Mathf.Max(.1f,200f/closest);
                    report.Warn("PS150",camera.name,"Content outside the Lens camera range was scaled toward two meters. Add PolyVolume to set an explicit scale.");
                }
            }
            if(volume&&!volume.alignCamera)origin=Vector3.zero;
            entry["name"]=scene.name;entry["scale"]=scale;entry["offset"]=V(volume?volume.offset:Vector3.zero);
            entry["followCamera"]=volume&&volume.followCamera&&align&&camera&&!camera.orthographic;
            entry["followViewer"]=volume&&volume.followViewer;
            entry["origin"]=V(origin);entry["rotation"]=V(rotation);
            if(Standalone)entry["maxDt"]=Time.maximumDeltaTime;
            entry["dt"]=FixedStep(Time.fixedDeltaTime,volume?(int?)volume.ticksPerSecond:null);
            entry["camera"]=camera?Id(camera.transform):0;
            entry["fov"]=camera?camera.fieldOfView:40f;
            entry["aspect"]=ScreenAspect(camera,volume);
            entry["ortho"]=camera&&camera.orthographic?camera.orthographicSize:0;
        }
        // Serialized objects in different single-load levels do not all
        // occupy the live hierarchy. Templates, including their children,
        // are always resident. Runtime loads must also account for instances
        // and any DontDestroyOnLoad roots retained by the game.
        void CheckObjectBudget(Scene first,JArray nodes)
        {
            const int maxCatalog=65536, maxLoaded=32768;
            if(nodes.Count>maxCatalog){
                report.Error("PS124",first.name,"More than 65,536 serialized objects. Split the scene catalog or exclude unused roots.");
                return;
            }
            if(nodes.Count<=maxLoaded)return;
            int templates=nodes.Count(n=>n["prefab"]!=null);
            int start=catalog.Count==0?0:(int)catalog[0]["index"];
            var levels=nodes.Where(n=>n["prefab"]==null).GroupBy(n=>(int?)n["scene"]??start)
                .ToDictionary(g=>g.Key,g=>g.Count());
            if(catalog.Count==0){
                report.Error("PS124",first.name,"More than 32,768 loaded objects, including templates. Split the scene or exclude unused roots.");
                return;
            }
            foreach(var level in catalog){
                int total=templates+(levels.TryGetValue((int)level["index"],out int count)?count:0);
                if(total>maxLoaded)report.Error("PS124",(string)level["name"],
                    total+" loaded objects including "+templates+" templates. Reduce this level to 32,768 or fewer.");
            }
        }

        void SceneData(Scene first)
        {
            if(live||!Standalone||!Bundled&&!scripts.UsesScenes)return;
            foreach(var scene in new[]{first}.Concat(previewScenes)){
                if(!sceneIndices.TryGetValue(scene,out var index))continue;
                var entry=new JObject{{"index",index},{"path",scene.path}};
                if(addressScenes.Contains(scene))entry["addressOnly"]=true;
#if UNITY_6000_7_OR_NEWER
                if(scripts.QueriesSceneIdentifier&&scene.loadableSceneId.IsValid){
                    entry["loadableId"]=scene.loadableSceneId.ToString();
                    entry["loadableHash"]=scene.loadableSceneId.GetHashCode();
                }
#endif
                if(scene==first){
                    foreach(string key in new[]{"name","scale","offset","followCamera","followViewer","origin","rotation","dt","maxDt","camera","fov","aspect","ortho","display","screenDistance","screenWidth","screenPoke","transparentScreen","pointerOnly"})
                        if(data[key]!=null)entry[key]=data[key];
                }else{
                    var volumes=scene.GetRootGameObjects().SelectMany(g=>g.GetComponentsInChildren<PolyVolume>())
                        .Where(c=>c.enabled).ToArray();
                    if(volumes.Length>1)report.Error("PS001",scene.name,"Only one active PolyVolume is allowed.");
                    Placement(entry,scene,volumes.FirstOrDefault(),sceneCameras[scene]);
                }
                var roots=scene.GetRootGameObjects().Select(g=>g.transform)
                    .Where(t=>Id(t)>0&&!templates.Contains(t)).ToArray();
                var order=savedOrder.Roots(scene,roots,options.preparedAssets?.Order,report);
                if(order!=null&&!order.SequenceEqual(roots))
                    entry["rootOrder"]=new JArray(order.Select(Id));
                catalog.Add(entry);
            }
            if(scripts.LoadsScenes&&enabledCount>catalog.Count-addressScenes.Count)
                report.Warn("PS228",first.name,"Only bundled destinations can load. Include build scenes or provide additionalScenes before switching levels.");
            data["scenes"]=catalog;
        }
    }
}
