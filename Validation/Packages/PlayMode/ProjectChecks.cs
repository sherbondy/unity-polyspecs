#if UNITY_EDITOR
using System;
using System.Collections;
using System.IO;
using System.Linq;
using System.Collections.Generic;
using System.Security.Cryptography;
using NUnit.Framework;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine;
using UnityEngine.SceneManagement;
using UnityEngine.LowLevel;
using UnityEngine.TestTools;

namespace PolySpecs.Measurements
{
    // Uses Unity's own PlayerLoop. No dependency on any tested assembly.
    public sealed class ProjectChecks
    {
        static string Digest(string path)
        {
            using var h=SHA256.Create();
            return BitConverter.ToString(h.ComputeHash(File.ReadAllBytes(path))).Replace("-","").ToLowerInvariant();
        }

        [Serializable] sealed class Snapshot
        {
            public string unity, source;
            public int frames, scripts, renderers, rendered;
            public int seed=123456789;
            public bool geometry;
            [NonSerialized] public List<Surface> surfaces;
            public List<Frame> checkpoints=new List<Frame>();
            public double seconds, initial, fixedEpoch;
            public List<string> animatorStates = new List<string>();
            public List<Item> poses = new List<Item>();
            [NonSerialized] public readonly Dictionary<string,int> Seen = new Dictionary<string,int>(StringComparer.Ordinal);
        }

        [Serializable] sealed class Frame
        {
            public int frame;
            public List<Item> poses;
            public List<Surface> surfaces;
            public string random, beforeRender, beforeUpdate;
            public double fixedTime, time;
            public List<string> animators;
        }
        [Serializable] sealed class Item
        {
            public uint id;
            public float[] pose;
        }

        // Record the actual mesh submitted to MeshRenderer/CanvasRenderer,
        // not a string or an internal glyph count. This is opt-in because
        // position, UV, colour and index streams stay in the private lab.
        [Serializable] sealed class Surface
        {
            public uint id;
            public string kind,bytes;
            public int vertices,indices;
        }
        static void SurfaceData(Mesh mesh,uint id,string kind,Snapshot trace)
        {
            if(!mesh||mesh.vertexCount==0)return;
            Assert.IsTrue(mesh.isReadable,"Cannot inspect submitted mesh");
            var xyz=mesh.vertices;
            var uv=mesh.uv;
            var colors=mesh.colors32;
            var triangles=mesh.triangles;
            using var data=new MemoryStream();
            using var writer=new BinaryWriter(data);
            for(int i=0;i<xyz.Length;i++){
                var v=xyz[i];
                var pair=i<uv.Length?uv[i]:Vector2.zero;
                var c=i<colors.Length?colors[i]:new Color32(255,255,255,255);
                writer.Write(v.x);writer.Write(v.y);writer.Write(v.z);
                writer.Write(pair.x);writer.Write(pair.y);
                writer.Write(c.r);writer.Write(c.g);writer.Write(c.b);writer.Write(c.a);
            }
            foreach(var index in triangles)writer.Write(index);
            trace.surfaces.Add(new Surface{id=id,kind=kind,vertices=xyz.Length,indices=triangles.Length,
                bytes=Convert.ToBase64String(data.ToArray())});
        }
        static void Measure(Transform t,string parent,Snapshot trace)
        {
            if(!t.gameObject.activeInHierarchy)return;
            var path=parent+t.name;
            trace.Seen.TryGetValue(path,out int count);
            trace.Seen[path]=count+1;
            var key=count==0?path:path+"\0"+count;
            uint id=2166136261u;
            foreach(char c in key)id=unchecked((id^c)*16777619u);
            var p=t.position;
            var q=t.rotation;
            var s=t.lossyScale;
            var values=new[]{p.x,p.y,p.z,q.x,q.y,q.z,q.w,s.x,s.y,s.z};
            Assert.IsTrue(Array.TrueForAll(values,float.IsFinite),"Invalid transform");
            trace.poses.Add(new Item{id=id,pose=values});
            if(trace.geometry){
                if(t.TryGetComponent<MeshRenderer>(out var renderer)&&renderer.enabled&&t.TryGetComponent<MeshFilter>(out var filter))
                    SurfaceData(filter.sharedMesh,id,"world",trace);
                if(t.TryGetComponent<CanvasRenderer>(out var canvas))
                    SurfaceData(canvas.GetMesh(),id,"canvas",trace);
            }
            trace.scripts+=t.GetComponents<MonoBehaviour>().Count(x=>x&&x.isActiveAndEnabled);
            foreach(var a in t.GetComponents<Animator>().Where(a=>a.isActiveAndEnabled&&a.runtimeAnimatorController)){
                var state=a.GetCurrentAnimatorStateInfo(0);
                trace.animatorStates.Add(a.cullingMode+" "+state.shortNameHash+" "+state.normalizedTime);
            }
            if(t.GetComponents<Renderer>().Any(x=>x&&x.enabled))trace.renderers++;
            foreach(Transform child in t)Measure(child,path+"/",trace);
        }

        // A batch editor has no visible Game view. Render the existing
        // cameras through the project's own pipeline so skinned meshes are
        // subject to the same visibility decisions as in an active game.
        sealed class Observation : IDisposable
        {
            readonly PlayerLoopSystem previous;
            readonly Snapshot trace;
            readonly string path;
            public Exception error;
            string beforeUpdate;
            public Observation(string path,Snapshot trace)
            {
                this.path=path;
                this.trace=trace;
                previous=PlayerLoop.GetCurrentPlayerLoop();
                var loop=previous;
                var systems=previous.subSystemList.ToList();
                int index=systems.FindIndex(x=>x.type==typeof(UnityEngine.PlayerLoop.PostLateUpdate));
                if(index<0)throw new InvalidOperationException("PostLateUpdate missing");
                systems.Insert(index,new PlayerLoopSystem{type=typeof(Observation),updateDelegate=AfterLateUpdate});
                systems.Insert(systems.FindIndex(x=>x.type==typeof(UnityEngine.PlayerLoop.Update)),
                    new PlayerLoopSystem{type=typeof(Observation),updateDelegate=()=>{
                        beforeUpdate=JsonUtility.ToJson(UnityEngine.Random.state);
                    }});
                loop.subSystemList=systems.ToArray();
                PlayerLoop.SetPlayerLoop(loop);
            }
            void AfterLateUpdate()
            {
                if(error!=null||trace.frames>=60)return;
                try{
                    var scene=SceneManager.GetSceneByPath(path);
                    if(!scene.IsValid()||!scene.isLoaded)return;
                    if(trace.frames==0)trace.initial=Time.timeAsDouble-Time.deltaTime;
                    trace.frames++;
                    var beforeRender=JsonUtility.ToJson(UnityEngine.Random.state);
                    foreach(var cam in Camera.allCameras){
                        if(cam.gameObject.scene!=scene||cam.targetTexture||!cam.isActiveAndEnabled)continue;
                        int w=Mathf.Clamp(cam.pixelWidth,1,1920),h=Mathf.Clamp(cam.pixelHeight,1,1080);
                        var target=RenderTexture.GetTemporary(w,h,24);
                        var active=RenderTexture.active;
                        try{
                            cam.targetTexture=target;
                            cam.Render();
                            trace.rendered++;
                        }
                        finally{
                            cam.targetTexture=null;
                            RenderTexture.active=active;
                            RenderTexture.ReleaseTemporary(target);
                        }
                    }
                    if(trace.frames==60)trace.seconds=Time.timeAsDouble-trace.initial;
                    if(trace.frames==1||trace.frames%15==0||File.Exists("Inputs/full-trajectory")){
                        if(trace.geometry)Canvas.ForceUpdateCanvases();
                        trace.Seen.Clear();
                        trace.surfaces=new List<Surface>();
                        trace.scripts=trace.renderers=0;
                        trace.poses=new List<Item>();
                        trace.animatorStates.Clear();
                        foreach(var go in scene.GetRootGameObjects())Measure(go.transform,"",trace);
                        trace.checkpoints.Add(new Frame{frame=trace.frames,poses=trace.poses,surfaces=trace.surfaces,
                            fixedTime=Time.fixedTimeAsDouble,time=Time.timeAsDouble,
                            beforeUpdate=beforeUpdate,beforeRender=beforeRender,
                            animators=new List<string>(trace.animatorStates),random=JsonUtility.ToJson(UnityEngine.Random.state)});
                    }
                }
                catch(Exception ex){error=ex;}
            }
            public void Dispose()=>PlayerLoop.SetPlayerLoop(previous);
        }

        [UnityTest]
        public IEnumerator Playback()
        {
            var roots=new[]{"Assets"};
            var scenes=AssetDatabase.FindAssets("t:Scene",roots).Select(AssetDatabase.GUIDToAssetPath).ToArray();
            var original=SceneManager.GetActiveScene();
            var oldRandom=UnityEngine.Random.state;
            var rate=Time.captureDeltaTime;
            var scale=Time.timeScale;
            var directory=Directory.CreateDirectory("Builds/PackageAudit").FullName;
            try{
                Time.captureDeltaTime=1f/60;
                foreach(var entry in File.ReadAllLines("Inputs/package-projects.txt").Where(x=>x.Length>0)){
                    var parts=entry.Split('|');
                    string id=parts[0];
                    Assert.That(id,Does.Match("^[a-z0-9]{1,32}$"));
                    string path=scenes.Single(p=>Path.GetFileNameWithoutExtension(p)==parts[1]);
                    var trace=new Snapshot{source=Digest(path),unity=Application.unityVersion,geometry=parts.Length>3&&parts[3]=="geometry"};
                    Time.timeScale=1;
                    void Loaded(Scene active, LoadSceneMode mode){
                        if(active.path!=path)return;
                        SceneManager.SetActiveScene(active);
                        trace.fixedEpoch=Time.fixedTimeAsDouble;
                        UnityEngine.Random.InitState(trace.seed);
                    }
                    SceneManager.sceneLoaded+=Loaded;
                    try{
                        using var capture=new Observation(path,trace);
                        yield return EditorSceneManager.LoadSceneAsyncInPlayMode(path,new LoadSceneParameters(LoadSceneMode.Additive));
                        int deadline=Time.frameCount+120;
                        while(trace.frames<60&&capture.error==null&&Time.frameCount<deadline)yield return null;
                        if(capture.error!=null)throw capture.error;
                    }
                    finally{SceneManager.sceneLoaded-=Loaded;}
                    var scene=SceneManager.GetSceneByPath(path);
                    Assert.IsTrue(scene.isLoaded);
                    Assert.AreEqual(60,trace.frames);
                    Assert.Greater(trace.rendered,0);
                    Assert.Greater(trace.poses.Count,0);
                    Assert.Greater(trace.scripts,0);
                    SceneManager.SetActiveScene(original);
                    yield return SceneManager.UnloadSceneAsync(scene);
                    Assert.AreEqual(trace.source,Digest(path));
                    File.WriteAllText(Path.Combine(directory,id+".play"),JsonUtility.ToJson(trace));
                    Debug.Log(id+" reference "+trace.poses.Count+" active transforms and "+trace.scripts+" scripts");
                }
            }
            finally{
                UnityEngine.Random.state=oldRandom;
                Time.captureDeltaTime=rate;
                Time.timeScale=scale;
            }
        }
    }
}
#endif
