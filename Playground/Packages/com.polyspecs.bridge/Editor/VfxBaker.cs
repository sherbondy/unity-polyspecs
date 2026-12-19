using System;
using System.Collections.Generic;
using System.Globalization;
using System.IO;
using System.Linq;
using System.Text;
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
            if(p.type==typeof(int))return fx.GetInt(k).ToString();
            if(p.type==typeof(uint))return fx.GetUInt(k).ToString();
            if(p.type==typeof(bool))return fx.GetBool(k).ToString();
            if(p.type==typeof(Vector2))return fx.GetVector2(k).ToString("R",CultureInfo.InvariantCulture);
            if(p.type==typeof(Vector3))return fx.GetVector3(k).ToString("R",CultureInfo.InvariantCulture);
            if(p.type==typeof(Vector4))return fx.GetVector4(k).ToString("R",CultureInfo.InvariantCulture);
            if(p.type==typeof(AnimationCurve))return CurveData.Curve(fx.GetAnimationCurve(k)).ToString();
            if(p.type==typeof(Gradient))return CurveData.Ramp(fx.GetGradient(k)).ToString();
            if(typeof(Texture).IsAssignableFrom(p.type)||p.type==typeof(Mesh)){
                Object asset=p.type==typeof(Mesh)?(Object)fx.GetMesh(k):fx.GetTexture(k);
                if(asset&&AssetDatabase.TryGetGUIDAndLocalFileIdentifier(asset,out string guid,out long id))
                    return guid+":"+id+":"+AssetDatabase.GetAssetDependencyHash(AssetDatabase.GetAssetPath(asset));
            }
            return p.type.Name;
        }
        internal static string Key(VisualEffect fx)
        {
            var a=fx.visualEffectAsset;
            var path=AssetDatabase.GetAssetPath(a);
            var text=new StringBuilder(Application.unityVersion).Append('|').Append(QualitySettings.activeColorSpace)
                .Append('|').Append(AssetDatabase.GetAssetDependencyHash(path)).Append('|').Append(fx.initialEventName);
            var renderer=SceneCompiler.RendererData(null);
            if(renderer)text.Append('|').Append(AssetDatabase.GetAssetDependencyHash(AssetDatabase.GetAssetPath(renderer)));
            if(fx.TryGetComponent<Renderer>(out var layer))
                text.Append('|').Append(SortingLayer.GetLayerValueFromID(layer.sortingLayerID));
            var props=new List<VFXExposedProperty>();
            a.GetExposedProperties(props);
            foreach(var p in props.OrderBy(p=>p.name,StringComparer.Ordinal))text.Append('|').Append(p.name).Append('=').Append(Property(fx,p));
            return Hash128.Compute(text.ToString()).ToString();
        }
        internal static string Image(string key)=>Path.Combine(Folder,key+".png");
        internal static string Flow(string key)=>Path.Combine(Folder,key+".flow.png");
        static bool IsCached(string key)
        {
            if(!File.Exists(Manifest(key))||!File.Exists(Image(key)))return false;
            try{
                var meta=JObject.Parse(File.ReadAllText(Manifest(key)));
                return (bool?)meta["flow"]!=true||File.Exists(Flow(key));
            }catch(Exception){return false;}
        }
        internal static string Manifest(string key)=>Path.Combine(Folder,key+".json");

        [MenuItem("Tools/PolySpecs/Bake Visual Effects")]
        public static void BakeBuildScenes()=>Begin(true);

        /// <summary>Start an asynchronous capture. Inspect Busy and Status from the editor update loop.</summary>
        public static void Begin(bool includeBuildScenes=true,bool force=false)
        {
            if(Busy||EditorApplication.isCompiling||EditorApplication.isPlayingOrWillChangePlaymode)
                throw new InvalidOperationException("Bake one graph set at a time in Edit Mode.");
            if(SystemInfo.graphicsDeviceType==UnityEngine.Rendering.GraphicsDeviceType.Null||!SystemInfo.supportsComputeShaders)
                throw new NotSupportedException("Baking visual effects needs a Unity editor with graphics and compute support.");
            Directory.CreateDirectory(Folder);
            Baked=Empty=Cached=Errors=0;
            Status="Collecting effects";
            job=new Capture();
            try{job.Start(includeBuildScenes,force);}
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
            int next,left,bottom,right,top,wait,attempt;
            VisualEffect current;
            string id;
            bool linearSpace;
            void Add(VisualEffect source,bool force)
            {
                if(!source||!source.visualEffectAsset)return;
                var key=Key(source);
                if(!keys.Add(key))return;
                if(!force&&IsCached(key)){Cached++;return;}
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
                pending.Enqueue((fx,key));
            }
            void Scan(Scene scene,bool force)
            {
                foreach(var root in scene.GetRootGameObjects())
                    foreach(var fx in root.GetComponentsInChildren<VisualEffect>(true))Add(fx,force);
            }
            internal void Start(bool include,bool force)
            {
                var scene=SceneManager.GetActiveScene();
                preview=EditorSceneManager.NewPreviewScene();
                Scan(scene,force);
                var paths=new HashSet<string>();
                if(!string.IsNullOrEmpty(scene.path))paths.Add(scene.path);
                if(include)foreach(var entry in EditorBuildSettings.scenes.Where(e=>e.enabled&&File.Exists(e.path)))
                    if(paths.Add(entry.path)){
                        var existing=SceneManager.GetSceneByPath(entry.path);
                        if(existing.isLoaded)Scan(existing,force);
                        else{
                            var other=EditorSceneManager.OpenPreviewScene(entry.path);
                            try{Scan(other,force);}finally{EditorSceneManager.ClosePreviewScene(other);}
                        }
                    }
                foreach(var path in AssetDatabase.GetDependencies(paths.ToArray(),true)
                    .Where(p=>p.EndsWith(".prefab",StringComparison.OrdinalIgnoreCase)).OrderBy(p=>p,StringComparer.Ordinal)){
                    var asset=AssetDatabase.LoadAssetAtPath<GameObject>(path);
                    if(asset)foreach(var fx in asset.GetComponentsInChildren<VisualEffect>(true))Add(fx,force);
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
                EditorApplication.update-=Tick;
                AssemblyReloadEvents.beforeAssemblyReload-=Cancel;
                EditorApplication.quitting-=Cancel;
                calibration?.Dispose();
                if(camera){camera.enabled=false;camera.targetTexture=null;}
                if(preview.IsValid())EditorSceneManager.ClosePreviewScene(preview);
                if(raw)Object.DestroyImmediate(raw);
                if(target)RenderTexture.ReleaseTemporary(target);
                Status=(canceled?"Canceled. ":"Complete. ")+$"{Baked} baked, {Cached} reused, {Empty} empty, {Errors} errors.";
                job=null;
            }
            void Tick()
            {
                if(EditorApplication.isPlayingOrWillChangePlaymode||!camera){Finish(true);return;}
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
                    }
                    current.Simulate(1f/60,Steps);
                    if(next<0){
                        camera.backgroundColor=Color.clear;camera.Render();
                    }else{
                        var dark=Read(Color.clear);
                        var light=Read(Color.white);
                        var flow=measure?calibration.Measure(dark,light,calibration.Read(camera,Read)):null;
                        var color=new Color32[dark.Length];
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
                if(right<left){Empty++;return;}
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
                    var bytes=atlas.EncodeToPNG();
                    if(mapped){
                        atlas.SetPixels32(motion);atlas.Apply(false);
                        File.WriteAllBytes(Flow(id),atlas.EncodeToPNG());
                        info["flow"]=true;
                        info["bound"]=cutoff.Value;
                    }
                    File.WriteAllBytes(Image(id),bytes);
                    File.WriteAllText(Manifest(id),info.ToString(Newtonsoft.Json.Formatting.None));
                    Baked++;
                }finally{Object.DestroyImmediate(atlas);}
            }
        }
    }
}
