using System;
using System.IO;
using System.Linq;
using System.Collections.Generic;
using System.Security.Cryptography;
using UnityEngine;
using UnityEngine.SceneManagement;
using UnityEngine.LowLevel;

namespace PolySpecs.Measurements
{
    // Compile this source in both isolated measurement assemblies. The game
    // under test has no references to the recorder or to PolySpecs.
    internal static class ProjectObservation
    {
        internal static string Digest(string path)
        {
            using var h=SHA256.Create();
            return BitConverter.ToString(h.ComputeHash(File.ReadAllBytes(path))).Replace("-","").ToLowerInvariant();
        }

        [Serializable] internal sealed class Snapshot
        {
            public string unity, source;
            public string runner, graphics;
            public string boundary="PostLateUpdate";
            public int width, height, endFrames, renderFrames;
            public int frames, scripts, renderers, rendered;
            public int seed=123456789;
            public bool geometry;
            [NonSerialized] public List<Surface> surfaces;
            public List<Frame> checkpoints=new List<Frame>();
            public double seconds, initial, fixedEpoch;
            // captureDeltaTime controls game time only. Preserve the wall
            // samples separately for menus, timers and live FPS displays.
            public List<double> wallClock=new List<double>(60);
            public List<string> animatorStates = new List<string>();
            public List<Item> poses = new List<Item>();
            [NonSerialized] public readonly Dictionary<string,int> Seen = new Dictionary<string,int>(StringComparer.Ordinal);
        }

        [Serializable] internal sealed class Frame
        {
            public int frame;
            public List<Item> poses;
            public List<Surface> surfaces;
            public string random, beforeRender, beforeUpdate;
            public double fixedTime, time;
            public List<string> animators;
        }
        [Serializable] internal sealed class Item
        {
            public uint id;
            public float[] pose;
        }

        // Record the actual mesh submitted to MeshRenderer/CanvasRenderer,
        // not a string or an internal glyph count. This is opt-in because
        // position, UV, colour and index streams stay in the private lab.
        [Serializable] internal sealed class Surface
        {
            public uint id;
            public string kind,bytes;
            public int vertices,indices;
        }
        static void SurfaceData(Mesh mesh,uint id,string kind,Snapshot trace)
        {
            if(!mesh||mesh.vertexCount==0)return;
            if(!mesh.isReadable)throw new InvalidDataException("Cannot inspect submitted mesh");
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
            if(!Array.TrueForAll(values,float.IsFinite))throw new InvalidDataException("Invalid transform");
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
        internal sealed class Observation : IDisposable
        {
            readonly PlayerLoopSystem previous;
            readonly Snapshot trace;
            readonly string path;
            public Exception error;
            string beforeUpdate;
            int wallFrame=-1;
            double wallSeconds;
            int lastRendered=-1;
            public Observation(string path,Snapshot trace)
            {
                this.path=path;
                this.trace=trace;
                trace.runner=Application.isEditor?"Play Mode":"Player";
                trace.graphics=SystemInfo.graphicsDeviceType.ToString();
                trace.width=Screen.width;
                trace.height=Screen.height;
                previous=PlayerLoop.GetCurrentPlayerLoop();
                var loop=previous;
                var systems=previous.subSystemList.ToList();
                int index=systems.FindIndex(x=>x.type==typeof(UnityEngine.PlayerLoop.PostLateUpdate));
                if(index<0)throw new InvalidOperationException("PostLateUpdate missing");
                // Capture both hosts at the completed frame boundary.
                // Before PostLateUpdate the same object can be active but
                // still be waiting for Start or the final canvas update.
                systems.Insert(index+1,new PlayerLoopSystem{type=typeof(Observation),updateDelegate=Capture});
                if(!Application.isEditor){
                    Camera.onPostRender+=Rendered;
                    UnityEngine.Rendering.RenderPipelineManager.endCameraRendering+=RenderedSrp;
                }
                systems.Insert(systems.FindIndex(x=>x.type==typeof(UnityEngine.PlayerLoop.Update)),
                    new PlayerLoopSystem{type=typeof(Observation),updateDelegate=()=>{
                        wallSeconds=Time.realtimeSinceStartupAsDouble;
                        wallFrame=Time.frameCount;
                        beforeUpdate=JsonUtility.ToJson(UnityEngine.Random.state);
                    }});
                loop.subSystemList=systems.ToArray();
                PlayerLoop.SetPlayerLoop(loop);
            }
            void RenderedSrp(UnityEngine.Rendering.ScriptableRenderContext context,Camera cam)=>Rendered(cam);
            void Rendered(Camera cam)
            {
                if(cam&&cam.gameObject.scene.path==path&&cam.isActiveAndEnabled&&!cam.targetTexture){
                    trace.rendered++;lastRendered=Time.frameCount;
                }
            }
            void Capture()
            {
                if(error!=null||trace.frames>=60)return;
                try{
                    var scene=SceneManager.GetSceneByPath(path);
                    if(!scene.IsValid()||!scene.isLoaded)return;
                    if(trace.frames==0)trace.initial=Time.timeAsDouble-Time.deltaTime;
                    if(wallFrame!=Time.frameCount)
                        throw new InvalidOperationException("Missing update clock");
                    trace.wallClock.Add(wallSeconds);
                    trace.frames++;
                    var beforeRender=JsonUtility.ToJson(UnityEngine.Random.state);
                    // Batch players deliver frame-end callbacks even if no drawable
                    // swap chain is attached. Guarantee real camera rendering.
                    if(lastRendered!=Time.frameCount)foreach(var cam in Camera.allCameras){
                        if(cam.gameObject.scene!=scene||cam.targetTexture||!cam.isActiveAndEnabled)continue;
                        int w=Mathf.Clamp(cam.pixelWidth,1,1920),h=Mathf.Clamp(cam.pixelHeight,1,1080);
                        var target=RenderTexture.GetTemporary(w,h,24);
                        var active=RenderTexture.active;
                        try{
                            cam.targetTexture=target;
                            cam.Render();
                            trace.rendered++;lastRendered=Time.frameCount;
                        }
                        finally{
                            cam.targetTexture=null;
                            RenderTexture.active=active;
                            RenderTexture.ReleaseTemporary(target);
                        }
                    }
                    if(lastRendered==Time.frameCount)trace.renderFrames++;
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
            public void Dispose()
            {
                Camera.onPostRender-=Rendered;
                UnityEngine.Rendering.RenderPipelineManager.endCameraRendering-=RenderedSrp;
                PlayerLoop.SetPlayerLoop(previous);
            }
        }
    }
}
