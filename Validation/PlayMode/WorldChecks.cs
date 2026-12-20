#if UNITY_EDITOR
using UnityEngine;
using UnityEngine.SceneManagement;
using UnityEngine.TestTools;
using UnityEditor.SceneManagement;
using UnityEditor;
using NUnit.Framework;
using System;
using System.Linq;
using System.IO;
using System.Collections;
using System.Collections.Generic;
using Newtonsoft.Json;

namespace PolySpecs.Measurements
{
    public sealed class WorldChecks
    {
        [UnityTest] public IEnumerator ScenePhysics()
        {
            Assert.IsTrue(Application.isBatchMode && Application.isPlaying);
            var folder=File.ReadAllText("Builds/latest-physics-series.txt").Trim();
            Assert.IsTrue(System.Text.RegularExpressions.Regex.IsMatch(folder,@"^Builds/SceneSeries-[0-9a-f]{32}$"));
            string config=File.ReadAllText("AgentScripts/physics-capture.txt").Trim();
            Assert.IsTrue(new[]{"smoke","plain","bundle","order"}.Contains(config));
            var smoke=config=="smoke";
            var bundle=config!="plain";
            var paths=File.ReadAllLines(folder+"/paths.txt");
            Assert.AreEqual(54,paths.Length);
            if(smoke)
                paths=paths.Where(p=>new[]{"CircleCollider2D","RelativeJoint2D_AngularOffset","HingeJoint2D_Limits"}.Contains(Path.GetFileNameWithoutExtension(p))).ToArray();
            var mode=Physics2D.simulationMode;
            var output=folder+"/"+config+"-"+Guid.NewGuid().ToString("N")+".ndjson";
            AssetBundle assets=null;
            Scene scene=default;
            var count=0;
            try{
                Physics2D.simulationMode=SimulationMode2D.Script;
                Dictionary<string,string> cooked=null;
                if(bundle){
                    assets=AssetBundle.LoadFromFile(folder+"/localphysics");
                    Assert.IsTrue(assets&&assets.isStreamedSceneAssetBundle);
                    cooked=assets.GetAllScenePaths().ToDictionary(p=>p,StringComparer.OrdinalIgnoreCase);
                    Assert.AreEqual(54,cooked.Count);
                }
                var options=new LoadSceneParameters(LoadSceneMode.Additive,LocalPhysicsMode.Physics2D);
                for(int run=0;run<5;run++){
                    var inputs=config=="order"&&(run&1)!=0?paths.Reverse():paths;
                    foreach(var path in inputs){
                        var source=bundle?cooked[path]:path;
                        var op=bundle?SceneManager.LoadSceneAsync(source,options):EditorSceneManager.LoadSceneAsyncInPlayMode(source,options);
                        Assert.IsNotNull(op);
                        yield return op;
                        scene=SceneManager.GetSceneAt(SceneManager.sceneCount-1);
                        Assert.IsTrue(scene.IsValid()&&scene.isLoaded&&string.Equals(scene.path,path,StringComparison.OrdinalIgnoreCase),
                            scene.path+" vs "+path);
                        var world=scene.GetPhysicsScene2D();
                        Assert.IsTrue(world.IsValid()&&world!=Physics2D.defaultPhysicsScene,"Local world");
                        var roots=scene.GetRootGameObjects();
                        var bodies=roots.SelectMany(root=>root.GetComponentsInChildren<Rigidbody2D>(true)).ToArray();
                        var moving=bodies.Select(b=>b.gameObject.activeInHierarchy&&b.bodyType==RigidbodyType2D.Dynamic&&b.simulated).ToArray();
                        var frames=new List<float[][]>();
                        for(int frame=0;frame<=100;frame++){
                            if(frame>0)Assert.IsTrue(world.Simulate(.02f));
                            if(frame==0||frame==1||frame%10==0)
                                frames.Add(bodies.Select(b=>new[]{b.position.x,b.position.y,b.rotation}).ToArray());
                        }
                        string name=Path.GetFileNameWithoutExtension(path);
                        File.AppendAllText(output,JsonConvert.SerializeObject(new{name,run,moving,frames})+"\n");
                        count++;
                        yield return SceneManager.UnloadSceneAsync(scene);
                        scene=default;
                    }
                }
                Assert.AreEqual(smoke?15:270,count);
                File.WriteAllText(folder+"/latest-"+config+".txt",Path.GetFileName(output));
            }finally{
                Physics2D.simulationMode=mode;
                if(scene.IsValid()&&scene.isLoaded)SceneManager.UnloadSceneAsync(scene);
                if(assets)assets.Unload(true);
            }
        }
    }
}
#endif
