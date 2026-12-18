#if UNITY_EDITOR
using System;
using System.Collections;
using System.IO;
using System.Linq;
using NUnit.Framework;
using PolySpecs.Arcade;
using UnityEditor.SceneManagement;
using UnityEngine;
using UnityEngine.SceneManagement;
using UnityEngine.TestTools;

namespace PolySpecs.Measurements
{
    // Run separately with LiveSurfaceTrials and the LiveWingTrace extension.
    // The game is the unchanged, editable scene from the starter project.
    public sealed class LiveWingChecks
    {
        static readonly Type Player=Type.GetType("PolySpecs.Editor.PlayToLens, PolySpecs.Editor");
        static T Read<T>(string name)=>(T)Player.GetProperty(name).GetValue(null);
        bool? touchInput;
        Scene original,scene;
        Glasswing game;
        int step,initialEpoch;

        [Serializable] sealed class Request
        {
            public int step,sides,leftId,rightId,starId;
            public string action;
            public Vector2 left,right;
            public bool verify,lit;
        }
        [Serializable] sealed class Result
        {
            public int steps,epochs,score,restarted;
        }

        [UnityTearDown] public IEnumerator Close()
        {
            if(touchInput.HasValue)Player.GetProperty("TouchInput").SetValue(null,touchInput.Value);
            if(original.isLoaded)SceneManager.SetActiveScene(original);
            if(scene.isLoaded)yield return SceneManager.UnloadSceneAsync(scene);
        }

        IEnumerator Send(string action,int sides,Vector2 left,Vector2 right,int contacts,bool verify=false)
        {
            var packet=new Request{
                action=action,step=++step,sides=sides,left=left,right=right,verify=verify,
                leftId=LiveObjectIds.Get(game.tips[0].gameObject),rightId=LiveObjectIds.Get(game.tips[1].gameObject),
                starId=LiveObjectIds.Get(game.lit[0]),lit=game.lit[0].activeSelf
            };
            var message=JsonUtility.ToJson(packet);
            float until=Time.realtimeSinceStartup+14;
            while(LensBridge.Read("wing.ack")!=step.ToString()){
                Assert.Less(Time.realtimeSinceStartup,until,"Native step "+step+" "+action+" "+Read<string>("Status"));
                LensBridge.Send("wing.input",message);
                yield return new WaitForSecondsRealtime(.09f);
            }
            while(Read<int>("TouchCount")!=contacts){
                Assert.Less(Time.realtimeSinceStartup,until,"Contacts after "+step+" "+action+" "+Read<string>("Status"));
                yield return null;
            }
            yield return null;
            yield return null;
            if(initialEpoch>0)Assert.AreEqual(initialEpoch,Read<int>("Epoch"),"Unexpected resnapshot on "+step);
        }

        [UnityTest] public IEnumerator CompleteFlightFromSimulator()
        {
            if(Player==null||!Read<bool>("Enabled")||Read<bool>("WiFi")||Read<string>("Endpoint")!="ws://127.0.0.1:7568")
                Assert.Ignore("Start the private LiveWingTrace host on loopback first.");
            touchInput=Read<bool>("TouchInput");
            Player.GetProperty("TouchInput").SetValue(null,true);
            original=SceneManager.GetActiveScene();
            scene=EditorSceneManager.LoadSceneInPlayMode("Assets/PolySpecs Arcade/Glasswing/Glasswing.unity",
                new LoadSceneParameters(LoadSceneMode.Additive));
            yield return null;
            Assert.IsTrue(SceneManager.SetActiveScene(scene));
            game=scene.GetRootGameObjects().Select(o=>o.GetComponent<Glasswing>()).Single(o=>o);
            // Match a 16:10 Game view without altering the user's window.
            game.view.aspect=game.view.GetComponent<PolyScreen>().aspectRatio;
            yield return null;
            Player.GetMethod("Resync").Invoke(null,null);
            Vector2 a=game.tips[0].localPosition,b=game.tips[1].localPosition;
            yield return Send("begin",0,a,b,0,true);
            initialEpoch=Read<int>("Epoch");
            yield return Send("pinch",1,new Vector2(-2,-1),b,1);
            Assert.AreEqual(1,game.HeldWings);
            yield return Send("cancel",1,a,b,0);
            Assert.AreEqual(0,game.HeldWings);
            Assert.That(Vector2.Distance(a,game.tips[0].localPosition),Is.LessThan(.001f));
            yield return Send("restore",0,a,b,0,true);

            for(int pair=0;pair<game.leftTargets.Length;pair++){
                Vector2 l=game.leftTargets[pair],r=game.rightTargets[pair];
                bool poke=pair==2;
                if(poke)yield return Send("near",3,l,r,0);
                else yield return Send("pinch",3,new Vector2(-2,0),new Vector2(2,0),2);
                yield return Send(poke?"touch":"pinch",3,l,r,2);
                Assert.That(Vector2.Distance(l,game.tips[0].localPosition),Is.LessThan(.001f),"Mint "+pair);
                Assert.That(Vector2.Distance(r,game.tips[1].localPosition),Is.LessThan(.001f),"Coral "+pair);
                yield return Send("positions",0,l,r,2,true);
                float until=Time.realtimeSinceStartup+3;
                while(game.Blooms==pair){
                    Assert.Less(Time.realtimeSinceStartup,until,"Pair "+pair);
                    yield return null;
                }
                Assert.AreEqual(pair+1,game.Blooms);
                Assert.IsTrue(game.lit[pair].activeSelf);
                yield return Send(poke?"near":"release",3,l,r,0);
                yield return new WaitForSecondsRealtime(.78f);
            }
            Assert.IsTrue(game.Complete);
            var button=(Vector2)game.restart.localPosition;
            yield return Send("near",2,a,button,0);
            yield return Send("touch",2,a,button,1);
            Assert.IsTrue(game.Complete);
            yield return Send("near",2,a,button,0);
            Assert.AreEqual(0,game.Blooms);
            Assert.IsTrue(game.lit.All(o=>!o.activeSelf));
            yield return Send("complete",0,a,b,0,true);
            File.WriteAllText("Builds/live-wing-check.json",JsonUtility.ToJson(new Result{
                steps=step,score=game.lit.Length,epochs=Read<int>("Epoch")-initialEpoch,restarted=1
            }));
        }
    }
}
#endif
