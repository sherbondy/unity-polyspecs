#if UNITY_EDITOR
using System;
using System.Collections;
using System.IO;
using System.Linq;
using System.Reflection;
using NUnit.Framework;
using UnityEditor.SceneManagement;
using UnityEngine;
using UnityEngine.SceneManagement;
using UnityEngine.TestTools;
using Object = UnityEngine.Object;

namespace PolySpecs.Measurements
{
    public sealed class PackageChecks
    {
        [Serializable]
        sealed class Trace
        {
            public string unity, key;
            public double epoch;
            public int checks;
            public float[] observations;
        }
        [UnityTest] public IEnumerator Reach() => Exercise("Reach");
        [UnityTest] public IEnumerator Timeline() => Exercise("Timeline");
        [UnityTest] public IEnumerator Async() => Exercise("Async");
        [UnityTest] public IEnumerator Letter() => Exercise("Letter");
        [UnityTest] public IEnumerator Numbers() => Exercise("Numbers");

        // Orthographic, black, one sample. Compare the same bounded regions
        // on the Lens without including the viewer's camera environment.
        static void CaptureInk(Scene scene,string label,float height)
        {
            const int w=256,h=64;
            var obj=new GameObject("Ink capture",typeof(Camera));
            var camera=obj.GetComponent<Camera>();
            camera.enabled=false;camera.orthographic=true;camera.orthographicSize=height*.5f;
            camera.aspect=w/(float)h;camera.nearClipPlane=.01f;camera.farClipPlane=10;
            camera.clearFlags=CameraClearFlags.SolidColor;camera.backgroundColor=Color.black;
            camera.allowHDR=false;camera.allowMSAA=false;
            var target=scene.GetRootGameObjects().SelectMany(x=>x.GetComponentsInChildren<Transform>()).Single(x=>x.name==label);
            obj.transform.position=target.position-Vector3.forward;
            var pixels=new Texture2D(w,h,TextureFormat.RGBA32,false,true);
            var texture=RenderTexture.GetTemporary(w,h,24,RenderTextureFormat.ARGB32,RenderTextureReadWrite.Linear);
            var last=RenderTexture.active;
            try{
                camera.targetTexture=texture;
                Canvas.ForceUpdateCanvases();
                camera.Render();
                RenderTexture.active=texture;
                pixels.ReadPixels(new Rect(0,0,w,h),0,0);
                pixels.Apply(false);
                var data=pixels.GetPixels32().Select(c=>c.g).ToArray();
                Assert.Greater(data.Count(v=>v>127),64,label+" rendered no ink");
                Directory.CreateDirectory("Builds");
                File.WriteAllBytes("Builds/ink-"+label+".raw",data);
            }
            finally{
                camera.targetTexture=null;RenderTexture.active=last;
                RenderTexture.ReleaseTemporary(texture);
                Object.Destroy(pixels);Object.Destroy(obj);
            }
        }
        internal static IEnumerator Exercise(string key,string behaviour=null)
        {
            var rate=Time.captureDeltaTime;
            var scale=Time.timeScale;
            try{
                Time.captureDeltaTime=1f/60;
                Time.timeScale=1;
                yield return Observe(key,behaviour);
            }finally{
                Time.captureDeltaTime=rate;
                Time.timeScale=scale;
            }
        }
        static IEnumerator Observe(string key,string behaviour)
        {
            var path = "Assets/Compatibility/" + key + ".unity";
            var load = EditorSceneManager.LoadSceneAsyncInPlayMode(path, new LoadSceneParameters(LoadSceneMode.Additive));
            yield return load;
            var scene = SceneManager.GetSceneByPath(path);
            Assert.IsTrue(scene.isLoaded);
            var client = scene.GetRootGameObjects().Single(x => x.name == "Client");
            var trial = client.GetComponents<MonoBehaviour>().Single(x => x.GetType().Name == (behaviour??key) + "Trial");
            T Read<T>(string name) => (T)trial.GetType().GetField(name,BindingFlags.Instance|BindingFlags.Public).GetValue(trial);
            var end = Time.realtimeSinceStartup + 30;
            while (!Read<bool>("complete") && Time.realtimeSinceStartup < end)
            {
                // A headless player can otherwise render hundreds of frames
                // between two real-time polls. Match a 60 Hz clock for
                // WaitForSecondsRealtime as well as the simulation clock.
                if(Application.isBatchMode&&key=="Numbers")System.Threading.Thread.Sleep(17);
                yield return null;
            }
            bool complete = Read<bool>("complete");
            string failure = Read<string>("failure");
            var count = Read<int>("count");
            var trace = new Trace { key=key, unity=Application.unityVersion,
                epoch=trial.GetType().GetField("epoch")?.GetValue(trial) is double clock?clock:0,
                checks=Read<int>("checks"), observations=Read<float[]>("observations").Take(count).ToArray() };
            if(key=="Letter" && complete && string.IsNullOrEmpty(failure)){
                yield return null;
                CaptureInk(scene,"Heading",.124f);
                CaptureInk(scene,"Caption",.076f);
            }
            yield return SceneManager.UnloadSceneAsync(scene);
            Assert.IsTrue(complete,key+" timed out");
            Assert.IsTrue(string.IsNullOrEmpty(failure),failure);
            Assert.Greater(trace.checks,1);
            Assert.Greater(trace.observations.Length,0);
            Assert.IsTrue(trace.observations.All(x=>!float.IsNaN(x)&&!float.IsInfinity(x)));
            Directory.CreateDirectory("Builds");
            File.WriteAllText("Builds/reference-"+key.ToLowerInvariant()+".json",JsonUtility.ToJson(trace));
            Debug.Log(key+" reference "+count+" observations "+trace.checks+" checks");
        }
    }
}
#endif
