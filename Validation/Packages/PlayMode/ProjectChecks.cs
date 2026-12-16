#if UNITY_EDITOR
using System;
using System.Collections;
using System.IO;
using System.Linq;
using static PolySpecs.Measurements.ProjectObservation;
using NUnit.Framework;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine;
using UnityEngine.SceneManagement;
using UnityEngine.TestTools;

namespace PolySpecs.Measurements
{
    // Uses Unity's own PlayerLoop. No dependency on any tested assembly.
    public sealed class ProjectChecks
    {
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
                    Assert.AreEqual(60,trace.renderFrames);
                    Assert.GreaterOrEqual(trace.rendered,60);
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
