using System;
using System.Collections.Generic;
using System.Globalization;
using System.IO;
using System.Linq;
using System.Text;
using System.Threading;
using System.Threading.Tasks;
using Newtonsoft.Json.Linq;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine;
using UnityEngine.SceneManagement;
using UnityEngine.VFX;
using Object=UnityEngine.Object;

namespace PolySpecs.Editor
{
    /// <summary>Captures planar Visual Effect Graph playback in a private preview scene.</summary>
    public static class VfxBaker
    {
        const string Folder="Library/PolySpecs/GraphFrames/7";
        const int Resolution=192,Columns=8,Steps=4;
        static Capture job;
        public static bool Busy=>job!=null;
        public static string Status {get;private set;}="Ready";
        public static int Baked {get;private set;}
        public static int Empty {get;private set;}
        public static int Cached {get;private set;}
        public static int Errors {get;private set;}

        static string Invariant(float v)=>v.ToString("R",CultureInfo.InvariantCulture);
        static string Property(VisualEffect fx,VFXExposedProperty p)
        {
            string k=p.name;
            if(p.type==typeof(float))return Invariant(fx.GetFloat(k));
            if(p.type==typeof(Matrix4x4)){
                var m=fx.GetMatrix4x4(k);
                return string.Join(",",Enumerable.Range(0,16).Select(i=>Invariant(m[i])));
            }
            if(p.type==typeof(int))return fx.GetInt(k).ToString();
            if(p.type==typeof(uint))return fx.GetUInt(k).ToString();
            if(p.type==typeof(bool))return fx.GetBool(k).ToString();
            if(p.type==typeof(Vector2))return fx.GetVector2(k).ToString("R",CultureInfo.InvariantCulture);
            if(p.type==typeof(Vector3))return fx.GetVector3(k).ToString("R",CultureInfo.InvariantCulture);
            if(p.type==typeof(Vector4)||p.type==typeof(Color))return fx.GetVector4(k).ToString("R",CultureInfo.InvariantCulture);
            if(p.type==typeof(AnimationCurve))return CurveData.Curve(fx.GetAnimationCurve(k)).ToString();
            if(p.type==typeof(Gradient))return CurveData.Ramp(fx.GetGradient(k)).ToString();
            if(typeof(Texture).IsAssignableFrom(p.type)||p.type==typeof(Mesh)){
                Object asset=p.type==typeof(Mesh)?(Object)fx.GetMesh(k):fx.GetTexture(k);
                if(asset&&AssetDatabase.TryGetGUIDAndLocalFileIdentifier(asset,out string guid,out long id))
                    return guid+":"+id+":"+AssetDatabase.GetAssetDependencyHash(AssetDatabase.GetAssetPath(asset));
            }
            return p.type.Name;
        }
        internal static string Key(VisualEffect fx)=>Signature(fx).Key();
        internal static GraphSignature Signature(VisualEffect fx)
        {
            var a=fx.visualEffectAsset;
            var path=AssetDatabase.GetAssetPath(a);
            var text=new StringBuilder(Application.unityVersion).Append('|').Append(QualitySettings.activeColorSpace)
                .Append('|').Append(AssetDatabase.GetAssetDependencyHash(path)).Append('|').Append(fx.initialEventName);
            var pipeline=UnityEngine.Rendering.GraphicsSettings.currentRenderPipeline;
            if(pipeline&&AssetDatabase.Contains(pipeline))
                text.Append('|').Append(AssetDatabase.GetAssetDependencyHash(AssetDatabase.GetAssetPath(pipeline)));
            var renderer=SceneCompiler.RendererData(null);
            if(renderer)text.Append('|').Append(AssetDatabase.GetAssetDependencyHash(AssetDatabase.GetAssetPath(renderer)));
            if(fx.TryGetComponent<Renderer>(out var layer))
                text.Append('|').Append(SortingLayer.GetLayerValueFromID(layer.sortingLayerID)).Append(':').Append(layer.sortingOrder);
            var props=new List<VFXExposedProperty>();
            a.GetExposedProperties(props);
            return new GraphSignature(text.ToString(),props.OrderBy(p=>p.name,StringComparer.Ordinal)
                .Select(p=>(p.name,p.type==typeof(Color)?typeof(Vector4):p.type,Property(fx,p))).ToArray());
        }
        internal static string Image(string key)=>Path.Combine(Folder,key+".png");
        internal static string Flow(string key)=>Path.Combine(Folder,key+".flow.png");
        internal static bool ValidFrames(JObject meta,byte[] image,byte[] flow)
        {
            if(image==null||image.Length==0||meta?["cache"] is not JObject cache||
                (string)cache["image"]!=Format.Hash(image))return false;
            if((bool?)meta["flow"]==true){
                if(flow==null||flow.Length==0||(string)cache["flow"]!=Format.Hash(flow))return false;
            }else if(flow!=null||cache["flow"]!=null)return false;
            var payload=(JObject)meta.DeepClone();
            payload.Remove("cache");
            return (string)cache["layout"]==Format.Hash(Encoding.UTF8.GetBytes(payload.ToString(Newtonsoft.Json.Formatting.None)));
        }
        internal static JObject SealFrames(JObject layout,byte[] image,byte[] flow)
        {
            layout=JObject.Parse(layout.ToString(Newtonsoft.Json.Formatting.None));
            var cache=new JObject{
                {"image",Format.Hash(image)},
                {"layout",Format.Hash(Encoding.UTF8.GetBytes(layout.ToString(Newtonsoft.Json.Formatting.None)))}};
            if(flow!=null)cache["flow"]=Format.Hash(flow);
            layout["cache"]=cache;
            return layout;
        }
        internal static JObject ReadFrames(string key,out byte[] image,out byte[] flow)
        {
            var layout=JObject.Parse(File.ReadAllText(Manifest(key)));
            image=File.ReadAllBytes(Image(key));
            flow=(bool?)layout["flow"]==true?File.ReadAllBytes(Flow(key)):null;
            if(!ValidFrames(layout,image,flow))throw new InvalidDataException("Stale or incomplete bake. Bake this graph again.");
            layout.Remove("cache");
            return layout;
        }
        internal static bool Silent(string key)
        {
            // Distinguish an observed fully transparent state from a
            // missing bake. A changed image can never validate as silent.
            string file=Manifest(key);
            return File.Exists(file)&&new FileInfo(file).Length<100&&
                File.ReadAllText(file)==SilentMarker(key);
        }
        static string SilentMarker(string key)=>"{\"silent\":\""+key+"\"}";
        static bool IsCached(string key)
        {
            if(!File.Exists(Manifest(key))||!File.Exists(Image(key)))return false;
            try{ReadFrames(key,out _,out _);return true;}
            catch(Exception){return false;}
        }
        internal static string Manifest(string key)=>Path.Combine(Folder,key+".json");

        [MenuItem("Tools/PolySpecs/Bake Visual Effects")]
        public static void BakeBuildScenes()=>Begin(true);

        /// <summary>Start an asynchronous capture of the active scene and optionally enabled build scenes.</summary>
        public static void Begin(bool includeBuildScenes=true,bool force=false)=>
            Begin(new BuildOptions{includeBuildScenes=includeBuildScenes},force);

        /// <summary>Capture the same active, enabled and additional scenes selected for export.</summary>
        public static void Begin(BuildOptions options,bool force=false)=>Launch(SceneManager.GetActiveScene(),options,force,default,null);

        /// <summary>Await all referenced graph captures on the Unity Editor thread. Cancellation discards the unfinished capture.</summary>
        public static Task PrepareAsync(bool includeBuildScenes=true,bool force=false,CancellationToken cancellationToken=default)=>
            PrepareAsync(new BuildOptions{includeBuildScenes=includeBuildScenes},force,cancellationToken);

        /// <summary>Prepare effects for the active scene and the scenes selected for this build.</summary>
        public static Task PrepareAsync(BuildOptions options,bool force=false,CancellationToken cancellationToken=default)=>
            PrepareSceneAsync(null,options,force,cancellationToken);

        internal static Task PrepareSceneAsync(Scene? scene,BuildOptions options,bool force=false,CancellationToken cancellationToken=default)
        {
            if(cancellationToken.IsCancellationRequested)return Task.FromCanceled(cancellationToken);
            var done=new TaskCompletionSource<bool>(TaskCreationOptions.RunContinuationsAsynchronously);
            Launch(scene??SceneManager.GetActiveScene(),options,force,cancellationToken,done);
            return done.Task;
        }

        static void Launch(Scene scene,BuildOptions options,bool force,CancellationToken token,TaskCompletionSource<bool> done)
        {
            if(options==null)throw new ArgumentNullException(nameof(options));
            if(Busy||EditorApplication.isCompiling||EditorApplication.isPlayingOrWillChangePlaymode)
                throw new InvalidOperationException("Bake one graph set at a time in Edit Mode.");
            Baked=Empty=Cached=Errors=0;
            Status="Collecting effects";
            job=new Capture(token,done);
            try{job.Start(scene,options,force);}
            catch{Cancel();throw;}
        }

        public static void Cancel()
        {
            if(job!=null)job.Finish(true);
        }


        // The first visible frame can follow a chain of delayed spawners.
        // Keep time in samples and store only the useful texture window.
        internal struct CaptureWindow
        {
            const int Search=240,Minimum=36,Maximum=60;
            int count;
            internal int Lead {get;private set;}
            internal int Gap {get;private set;}
            internal int Length {get;private set;}
            internal bool Complete {get;private set;}
            internal bool Loop {get;private set;}
            internal bool Sample(bool visible)
            {
                if(Complete)throw new InvalidOperationException("Capture window closed.");
                if(count==0&&!visible){
                    Complete=++Lead==Search;
                    return false;
                }
                if(Lead>=Minimum&&count>0&&(!visible||Gap>0)){
                    // Estimate a repeat interval from a second emission. Never
                    // allocate atlas tiles for a long pause between bursts.
                    if(visible){Loop=Complete=true;}
                    else if(++Gap==Search){Gap=0;Complete=true;}
                    return false;
                }
                count++;
                if(visible)Length=count;
                if(count==Maximum){
                    Complete=true;
                    Loop=count-Length<3;
                    if(Loop)Gap=count-Length;
                }else if(count>=Minimum&&count-Length>=5)Complete=true;
                return true;
            }
        }

        // Keep per-system history in the Editor cache. SceneCompiler only
        // ships it when a compiled caller observes particle/spawner state.
        // Initial and invisible samples are significant for delayed bursts.
        static JArray SpawnState(VisualEffect fx,string system,VFXSpawnerState state)
        {
            // Keep the fill and snapshot together. The native event attributes
            // backing spawnCount only exist for a populated spawner.
            var id=Shader.PropertyToID(system);
            if(!fx.HasSystem(id))throw new InvalidDataException("Missing spawn system "+system);
            fx.GetSpawnSystemInfo(id,state);
            static object Number(float x)=>float.IsFinite(x)?(object)x:
                float.IsPositiveInfinity(x)?"+":float.IsNegativeInfinity(x)?"-":"?";
            return new JArray((int)state.loopState,state.newLoop,Number(state.spawnCount),
                Number(state.deltaTime),Number(state.totalTime),Number(state.delayBeforeLoop),
                Number(state.loopDuration),Number(state.delayAfterLoop),state.loopIndex,state.loopCount);
        }
        sealed class SystemCapture : IDisposable
        {
            readonly List<string> particles=new List<string>(),spawn=new List<string>();
            readonly JArray frames=new JArray();
            VFXSpawnerState state;
            bool failed;
            internal void Sample(VisualEffect fx)
            {
                if(failed)return;
                try{
                    if(frames.Count==0){
                        fx.GetParticleSystemNames(particles);
                        fx.GetSpawnSystemNames(spawn);
                        if(spawn.Count>0)state=new VFXSpawnerState();
                    }
                    var sample=new JArray(fx.HasAnySystemAwake(),Mathf.Max(0,fx.aliveParticleCount));
                    foreach(string name in particles){
                        var info=fx.GetParticleSystemInfo(name);
                        var p=info.bounds.center;
                        var r=info.bounds.extents;
                        if(!float.IsFinite(p.x+p.y+p.z+r.x+r.y+r.z))throw new InvalidDataException("Non-finite system bounds.");
                        sample.Add(new JArray(info.aliveCount,info.capacity,info.sleeping,p.x,p.y,p.z,r.x,r.y,r.z));
                    }
                    foreach(string name in spawn)sample.Add(SpawnState(fx,name,state));
                    // Store each distinct interval once, including idle spans.
                    if(frames.Last is JArray previous&&JToken.DeepEquals(previous[1],sample))previous[0]=(int)previous[0]+1;
                    else frames.Add(new JArray(1,sample));
                }catch(Exception ex){
                    failed=true;
                    Debug.LogWarning("PolySpecs could not read VFX system counters for "+fx.name+". "+ex.Message);
                }
            }
            internal JObject Data()=>failed||frames.Count==0?null:new JObject{
                {"particles",new JArray(particles)},{"spawn",new JArray(spawn)},{"runs",frames}};
            public void Dispose(){state?.Dispose();state=null;}
        }

        sealed class Capture
        {
            Scene preview;
            Camera camera;
            RenderTexture target;
            Texture2D raw;
            readonly Queue<(VisualEffect fx,string key)> pending=new Queue<(VisualEffect,string)>();
            readonly List<Color32[]> frames=new List<Color32[]>();
            readonly List<int> counts=new List<int>();
            readonly HashSet<string> keys=new HashSet<string>();
            readonly List<Color32[]> flows=new List<Color32[]>();
            VfxRefraction calibration;
            int? cutoff;
            bool measure;
            readonly Dictionary<string,bool> readsBackdrop=new Dictionary<string,bool>();
            CaptureWindow window;
            SystemCapture systems;
            int next,left,bottom,right,top,wait,attempt;
            VisualEffect current;
            string id;
            bool linearSpace;
            readonly CancellationToken token;
            readonly TaskCompletionSource<bool> done;
            internal Capture(CancellationToken token,TaskCompletionSource<bool> done)
            {
                this.token=token;
                this.done=done;
            }
            static bool HasGraphs(string[] paths)=>paths.Any(path=>path.EndsWith(".vfx",StringComparison.OrdinalIgnoreCase));
            void Add(VisualEffect source,bool force)
            {
                if(!source||!source.visualEffectAsset)return;
                var request=Signature(source);
                Queue(source,request.Key(),force,null);
                var cases=request.Cases(writes,out bool limited);
                foreach(var changes in cases)Queue(source,request.Key(changes),force,changes);
                if(limited&&!warned){
                    warned=true;
                    Debug.LogWarning("PolySpecs capped the effect state search. Bake explicit scene or prefab variants for other values.");
                }
            }
            readonly ScriptCompiler.GraphLiterals writes=new ScriptCompiler.GraphLiterals();
            bool warned;
            void Queue(VisualEffect source,string key,bool force,ScriptCompiler.GraphValue[] changes)
            {
                if(!keys.Add(key))return;
                if(!force&&Silent(key)){Empty++;return;}
                if(!force&&IsCached(key)){Cached++;return;}
                if(!preview.IsValid()){
                    if(SystemInfo.graphicsDeviceType==UnityEngine.Rendering.GraphicsDeviceType.Null||!SystemInfo.supportsComputeShaders)
                        throw new NotSupportedException("Baking visual effects needs a Unity editor with graphics and compute support.");
                    Directory.CreateDirectory(Folder);
                    preview=EditorSceneManager.NewPreviewScene();
                }
                var clone=new GameObject(source.name);
                clone.SetActive(false);SceneManager.MoveGameObjectToScene(clone,preview);
                var fx=clone.AddComponent<VisualEffect>();
                EditorUtility.CopySerialized(source,fx);
                fx.enabled=true;fx.resetSeedOnPlay=false;fx.startSeed=173;
                if(source.TryGetComponent<Renderer>(out var renderer)){
                    var copy=fx.GetComponent<Renderer>();
                    copy.sortingLayerID=renderer.sortingLayerID;
                    copy.sortingOrder=renderer.sortingOrder;
                }
                if(changes!=null){
                    foreach(var change in changes)change.Apply(fx);
                    if(Key(fx)!=key)throw new InvalidOperationException("The graph rejected one or more exposed values on "+source.name+".");
                }
                pending.Enqueue((fx,key));
            }
            void Scan(Scene scene,bool force)
            {
                var roots=scene.GetRootGameObjects();
                var effects=roots.SelectMany(r=>r.GetComponentsInChildren<VisualEffect>(true)).ToArray();
                if(effects.Length==0&&!scene.isDirty&&!string.IsNullOrEmpty(scene.path)&&
                    !HasGraphs(AssetDatabase.GetDependencies(scene.path,true)))return;
                writes.Scan(roots.SelectMany(r=>r.GetComponentsInChildren<MonoBehaviour>(true)));
                foreach(var fx in effects)Add(fx,force);
            }
            internal void Start(Scene scene,BuildOptions options,bool force)
            {
                var levels=LensBuild.ExportPaths(scene.path,options).Skip(1).ToArray();
                if(levels.Length>SceneCompiler.MaxAdditionalScenes)
                    throw new NotSupportedException($"Split the build into at most {SceneCompiler.MaxAdditionalScenes} additional scenes.");
                foreach(var path in levels)LensBuild.RequireLevel(path);
                Scan(scene,force);
                var paths=new HashSet<string>(levels,StringComparer.Ordinal);
                if(!string.IsNullOrEmpty(scene.path))paths.Add(scene.path);
                foreach(var path in levels){
                    var existing=SceneManager.GetSceneByPath(path);
                    if(existing.isLoaded)Scan(existing,force);
                    else if(HasGraphs(AssetDatabase.GetDependencies(path,true))){
                        var other=SceneCompiler.ReadCatalogScene(path);
                        try{Scan(other,force);}finally{EditorSceneManager.ClosePreviewScene(other);}
                    }
                }
                // Follow unsaved references as well as saved scene dependencies.
                // Prefabs created by code often have no instance in the scene.
                var prefabs=new HashSet<GameObject>();
                void ScanPrefab(GameObject prefab)
                {
                    if(!prefab||!prefabs.Add(prefab))return;
                    var effects=prefab.GetComponentsInChildren<VisualEffect>(true);
                    if(effects.Length==0)return;
                    writes.Scan(prefab.GetComponentsInChildren<MonoBehaviour>(true));
                    foreach(var fx in effects)Add(fx,force);
                }
                if(paths.Count>0){
                    var dependencies=AssetDatabase.GetDependencies(paths.ToArray(),true);
                    if(HasGraphs(dependencies))foreach(var path in dependencies
                        .Where(p=>p.EndsWith(".prefab",StringComparison.OrdinalIgnoreCase)).OrderBy(p=>p,StringComparer.Ordinal))
                        ScanPrefab(AssetDatabase.LoadAssetAtPath<GameObject>(path));
                }
                foreach(var loaded in Enumerable.Range(0,SceneManager.sceneCount).Select(SceneManager.GetSceneAt).ToArray()){
                    if(!loaded.isLoaded||!loaded.isDirty||loaded!=scene&&!paths.Contains(loaded.path))continue;
                    foreach(var go in EditorUtility.CollectDependencies(loaded.GetRootGameObjects()).OfType<GameObject>())
                        if(EditorUtility.IsPersistent(go)&&go.transform.parent==null)ScanPrefab(go);
                }
                if(pending.Count==0){Finish(false);return;}
                var main=new GameObject("Effect capture");
                SceneManager.MoveGameObjectToScene(main,preview);
                // Unity prepares the per-camera buffers for sorted VFX outputs
                // only for active cameras. A disabled camera can report live
                // particles and still draw an empty alpha-sorted system.
                camera=main.AddComponent<Camera>();camera.scene=preview;
                camera.orthographic=true;camera.aspect=1;camera.orthographicSize=2;
                camera.transform.position=Vector3.back*50;camera.farClipPlane=200;
                camera.clearFlags=CameraClearFlags.SolidColor;
#if !UNITY_6000_7_OR_NEWER
                camera.useOcclusionCulling=false;
#endif
                bool hdr=SystemInfo.SupportsRenderTextureFormat(RenderTextureFormat.ARGBHalf)&&
                         SystemInfo.SupportsTextureFormat(TextureFormat.RGBAHalf);
                cutoff=hdr?SceneCompiler.CameraTextureLayer(null):null;
                target=RenderTexture.GetTemporary(Resolution,Resolution,24,hdr?RenderTextureFormat.ARGBHalf:RenderTextureFormat.ARGB32,RenderTextureReadWrite.Linear);
                camera.targetTexture=target;
                camera.enabled=true;
                raw=new Texture2D(Resolution,Resolution,hdr?TextureFormat.RGBAHalf:TextureFormat.RGBA32,false,true);
                linearSpace=QualitySettings.activeColorSpace==ColorSpace.Linear;
                if(cutoff.HasValue){
                    var prev=RenderTexture.active;
                    try{calibration=new VfxRefraction(camera,Resolution,Read);}
                    finally{RenderTexture.active=prev;}
                }
                EditorApplication.update+=Tick;
                AssemblyReloadEvents.beforeAssemblyReload+=Cancel;
                EditorApplication.quitting+=Cancel;
                EditorApplication.QueuePlayerLoopUpdate();
            }

            internal void Finish(bool canceled)
            {
                if(job!=this)return;
                EditorApplication.update-=Tick;
                AssemblyReloadEvents.beforeAssemblyReload-=Cancel;
                EditorApplication.quitting-=Cancel;
                try{
                    systems?.Dispose();systems=null;
                    calibration?.Dispose();
                    if(camera){camera.enabled=false;camera.targetTexture=null;}
                    if(preview.IsValid())EditorSceneManager.ClosePreviewScene(preview);
                    if(raw)Object.DestroyImmediate(raw);
                    if(target)RenderTexture.ReleaseTemporary(target);
                }catch(Exception e){
                    Errors++;
                    done?.TrySetException(e);
                    throw;
                }finally{
                    Status=(canceled?"Canceled. ":"Complete. ")+$"{Baked} baked, {Cached} reused, {Empty} empty, {Errors} errors.";
                    job=null;
                    if(canceled||token.IsCancellationRequested)done?.TrySetCanceled();
                    else if(Errors!=0)done?.TrySetException(new InvalidOperationException("Visual effect capture failed. "+Status));
                    else done?.TrySetResult(true);
                }
            }
            void Tick()
            {
                if(token.IsCancellationRequested||EditorApplication.isCompiling||EditorApplication.isPlayingOrWillChangePlaymode||!camera){Finish(true);return;}
                if(!current&&pending.Count==0){Finish(false);return;}
                var prev=RenderTexture.active;
                try{
                    if(!current){
                        (current,id)=pending.Dequeue();
                        Status=$"Baking {keys.Count-pending.Count} of {keys.Count} · {current.name}";
                        attempt=0;
                        var renderer=current.GetComponent<Renderer>();
                        renderer.enabled=true;
                        measure=false;
                        if(calibration!=null&&SortingLayer.GetLayerValueFromID(renderer.sortingLayerID)>cutoff){
                            string asset=AssetDatabase.GetAssetPath(current.visualEffectAsset);
                            if(!readsBackdrop.TryGetValue(asset,out measure))
                                readsBackdrop[asset]=measure=VfxRefraction.SamplesBackground(asset);
                        }
                        current.gameObject.SetActive(true);
                        current.pause=true;
                        current.Reinit();
                        camera.orthographicSize=2;
                        next=-5;wait=0;
                        left=bottom=Resolution;right=top=-1;
                        frames.Clear();counts.Clear();flows.Clear();window=default;calibration?.Reset();
                    }
                    // Keep simulation steps on separate player-loop updates.
                    // Simulate + Camera.Render in a tight loop reads stale GPU data.
                    if(next<0&&ShaderUtil.anythingCompiling&&wait++<240)return;
                    if(next==0){
                        var b=current.GetComponent<Renderer>().bounds;
                        var size=Mathf.Max(Mathf.Abs(b.center.x)+b.extents.x,Mathf.Abs(b.center.y)+b.extents.y);
                        if(attempt==0&&float.IsFinite(size)&&size>.01f)camera.orthographicSize=Mathf.Clamp(size*1.04f,.25f,32f);
                        current.Reinit();
                        if(attempt>0||current.initialEventName!="OnPlay")current.Play();
                        systems?.Dispose();systems=new SystemCapture();
                        systems.Sample(current);
                    }
                    current.Simulate(1f/60,Steps);
                    if(next<0){
                        camera.backgroundColor=Color.clear;camera.Render();
                    }else{
                        var dark=Read(Color.clear);
                        var light=Read(Color.white);
                        var flow=measure?calibration.Measure(dark,light,calibration.Read(camera,Read)):null;
                        var color=new Color32[dark.Length];
                        systems.Sample(current);
                        if(window.Sample(Matte(dark,light,color,flow))){
                            frames.Add(color);flows.Add(flow);
                            counts.Add(Mathf.Max(0,current.aliveParticleCount));
                        }
                    }
                    next++;
                    if(window.Complete){
                        bool empty=right<left;
                        bool cropped=!empty&&(left==0||right==Resolution-1||top==Resolution-1||bottom==0);
                        if((empty&&attempt==0)||(cropped&&attempt<2&&camera.orthographicSize<48)){
                            camera.orthographicSize=empty?1.6f:Mathf.Min(48f,camera.orthographicSize*1.75f);
                            attempt++;
                            next=-2;left=bottom=Resolution;right=top=-1;
                            frames.Clear();counts.Clear();flows.Clear();window=default;calibration?.Reset();
                        }else{
                            Write();current.gameObject.SetActive(false);current=null;
                        }
                    }
                }catch(Exception ex){
                    Errors++;
                    Debug.LogWarning("PolySpecs effect "+id+" could not bake. "+ex.Message);
                    if(current)current.gameObject.SetActive(false);
                    current=null;
                }finally{RenderTexture.active=prev;EditorApplication.QueuePlayerLoopUpdate();}
            }
            Color[] Read(Color clear)
            {
                camera.backgroundColor=clear;
                camera.Render();RenderTexture.active=target;
                raw.ReadPixels(new Rect(0,0,Resolution,Resolution),0,0,false);
                return raw.GetPixels();
            }
            byte Encode(float value)=>(byte)Mathf.RoundToInt(Mathf.Clamp01(linearSpace?Mathf.LinearToGammaSpace(value):value)*255);
            bool Matte(Color[] dark,Color[] light,Color32[] color,Color32[] flow)
            {
                bool visible=false;
                // Recover coverage against two backgrounds. Many additive URP
                // outputs write RGB without a corresponding alpha channel.
                for(int i=0;i<dark.Length;i++){
                    var d=dark[i];var l=light[i];
                    float a=1-((l.r-d.r)+(l.g-d.g)+(l.b-d.b))/3;
                    a=Mathf.Clamp01(Mathf.Max(Mathf.Max(a,d.r),Mathf.Max(d.g,d.b)));
                    if(a>=.012f)
                        color[i]=new Color32(Encode(d.r/a),Encode(d.g/a),Encode(d.b/a),(byte)Mathf.RoundToInt(255*a));
                    else if(flow==null||flow[i].b==0)continue;
                    visible=true;
                    int x=i%Resolution,y=i/Resolution;
                    left=Mathf.Min(left,x);bottom=Mathf.Min(bottom,y);right=Mathf.Max(right,x);top=Mathf.Max(top,y);
                }
                return visible;
            }
            void Write()
            {
                if(right<left){
                    File.WriteAllText(Manifest(id),SilentMarker(id));
                    Empty++;
                    return;
                }
                int length=window.Length,cols=Math.Min(Columns,Mathf.CeilToInt(Mathf.Sqrt(length))),rows=(length+cols-1)/cols;
                int w=right-left+1,h=top-bottom+1,cellW=w+4,cellH=h+4;
                var atlas=new Texture2D(cols*cellW,rows*cellH,TextureFormat.RGBA32,false);
                try{
                    var data=new Color32[atlas.width*atlas.height];var coords=new JArray();
                    bool mapped=calibration?.Found==true&&flows.Take(length).Any(f=>f!=null);
                    var motion=mapped?new Color32[data.Length]:null;
                    if(mapped)Array.Fill(motion,VfxRefraction.Neutral);
                    for(int i=0;i<length;i++){
                        int ox=(i%cols)*cellW+2,oy=(i/cols)*cellH+2;
                        for(int y=0;y<h;y++)
                            Array.Copy(frames[i],(bottom+y)*Resolution+left,data,(oy+y)*atlas.width+ox,w);
                        if(mapped&&flows[i]!=null)for(int y=0;y<h;y++)
                            Array.Copy(flows[i],(bottom+y)*Resolution+left,motion,(oy+y)*atlas.width+ox,w);
                        coords.Add(new JArray((ox+.5f)/atlas.width,(oy+.5f)/atlas.height,
                            (ox+w-.5f)/atlas.width,(oy+h-.5f)/atlas.height));
                    }
                    atlas.SetPixels32(data);atlas.Apply(false);
                    float unit=2*camera.orthographicSize/Resolution;
                    var info=new JObject{
                        {"seconds",Steps/60f},{"loop",window.Loop},{"delay",window.Lead*Steps/60f},
                        {"gap",window.Gap*Steps/60f},{"frames",coords},{"counts",new JArray(counts.Take(length))},
                        {"size",new JArray(w*unit,h*unit)},{"center",new JArray((left+w*.5f-Resolution*.5f)*unit,(bottom+h*.5f-Resolution*.5f)*unit)},
                        {"edge",left==0||right==Resolution-1||top==Resolution-1||bottom==0}};
                    if(systems?.Data() is JObject counters)info["counters"]=counters;
                    var bytes=atlas.EncodeToPNG();
                    byte[] pixels=null;
                    if(mapped){
                        atlas.SetPixels32(motion);atlas.Apply(false);
                        pixels=atlas.EncodeToPNG();
                        File.WriteAllBytes(Flow(id),pixels);
                        info["flow"]=true;
                        info["bound"]=cutoff.Value;
                    }
                    File.WriteAllBytes(Image(id),bytes);
                    // Publish the manifest last. Interrupted writes cannot validate
                    // against the image and displacement sheet of a different bake.
                    File.WriteAllText(Manifest(id),SealFrames(info,bytes,pixels).ToString(Newtonsoft.Json.Formatting.None));
                    Baked++;
                }finally{Object.DestroyImmediate(atlas);}
            }
        }
    }
}
