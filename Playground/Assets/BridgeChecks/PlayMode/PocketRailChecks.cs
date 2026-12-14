#if UNITY_EDITOR
using System.Collections;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using NUnit.Framework;
using UnityEngine;
using UnityEngine.SceneManagement;
using UnityEngine.TestTools;
using UnityEditor.SceneManagement;
using PolySpecs.Arcade;

namespace PolySpecs.Checks
{
    public sealed class PocketRailChecks
    {
        Scene scene;
        Camera view;
        PocketRail game;
        float step;
        readonly List<float> tape=new List<float>();

        [UnitySetUp] public IEnumerator Load()
        {
            SpatialInput.Reset();
            step=Time.captureDeltaTime;
            Time.captureDeltaTime=1f/60;
            scene=EditorSceneManager.LoadSceneInPlayMode("Assets/PolySpecs Arcade/Pocket Rail/Pocket Rail.unity",
                new LoadSceneParameters(LoadSceneMode.Additive));
            yield return null;yield return null;
            game=scene.GetRootGameObjects().Select(o=>o.GetComponent<PocketRail>()).Single(g=>g);
            view=game.sun.GetComponentInParent<Canvas>().worldCamera;
            Canvas.ForceUpdateCanvases();
            yield return null;
        }

        [UnityTearDown] public IEnumerator Close()
        {
            Time.captureDeltaTime=step;
            SpatialInput.Reset();
            SpecsHands.Lost(SpatialSource.Right);
            if(scene.isLoaded)yield return SceneManager.UnloadSceneAsync(scene);
        }

        void Render(string name)
        {
            var target=new RenderTexture(1200,1200,24);
            var previous=RenderTexture.active;
            var previousTarget=view.targetTexture;
            var pixels=new Texture2D(1200,1200,TextureFormat.RGB24,false);
            try{
                view.targetTexture=target;
                view.Render();
                RenderTexture.active=target;
                pixels.ReadPixels(new Rect(0,0,1200,1200),0,0);
                pixels.Apply();
                Directory.CreateDirectory("Builds/Tests");
                File.WriteAllBytes("Builds/Tests/rail-"+name+".png",pixels.EncodeToPNG());
            }finally{
                view.targetTexture=previousTarget;RenderTexture.active=previous;
                Object.Destroy(pixels);Object.Destroy(target);
            }
        }

        IEnumerator Press(Transform control,bool poke)
        {
            for(int i=0;i<3;i++){
                var p=control.position;
                if(poke&&i!=1)p-=Vector3.forward*.055f;
                var uv=view.WorldToViewportPoint(p);
                var ray=view.ViewportPointToRay(uv);
                if(poke)SpecsHands.Submit(SpatialSource.Right,Enumerable.Repeat(new Pose(p,Quaternion.identity),26).ToArray());
                else SpecsHands.Lost(SpatialSource.Right);
                bool pinch=!poke&&i==1;
                SpatialInput.Submit(SpatialSource.Right,poke?SpatialMode.Direct:SpatialMode.Ray,uv,ray,
                    p,Quaternion.LookRotation(ray.direction),null,pinch,pinch?1:0);
                yield return null;yield return null;
            }
        }

        IEnumerator Travel(float destination)
        {
            for(int i=0;i<600&&game.progress<destination&&!game.won;i++){
                var p=game.train.transform.localPosition;
                Assert.AreEqual(-.548f+1.096f*game.progress,p.x,.0001f,"authored route");
                if(game.progress>.21f&&game.progress<.8f)
                    Assert.AreEqual(.017f+.145f*(game.blend*2-1),p.y,.0001f,"blend weight");
                tape.Add(game.progress);tape.Add(game.blend);tape.Add(p.x);tape.Add(p.y);
                yield return null;
            }
            Assert.GreaterOrEqual(game.progress,destination-.0001f);
        }

        [System.Serializable] sealed class Record { public float[] data; }
        [UnityTest] public IEnumerator SwitchLinesAndDeliverFiveParcels()
        {
            Assert.IsFalse(game.running);
            Render("station");
            yield return Press(game.sun.transform,false);
            Assert.IsTrue(game.running&&game.high);
            yield return Travel(.24f);
            Assert.AreEqual(1,game.delivered);
            yield return Press(game.moon.transform,true);
            Assert.IsFalse(game.high);
            yield return Travel(.43f);
            Render("journey");
            yield return Travel(.52f);
            Assert.AreEqual(3,game.delivered);
            yield return Press(game.sun.transform,false);
            yield return Travel(.66f);
            Assert.AreEqual(4,game.delivered);
            yield return Press(game.moon.transform,true);
            yield return Travel(.78f);
            Assert.IsTrue(game.won);
            Assert.AreEqual("5 / 5",game.score.text);
            Assert.AreEqual("Again",game.resetLabel.text);
            Assert.IsTrue(game.cargo.All(p=>!p.gameObject.activeSelf));
            yield return Press(game.reset.transform,false);
            Assert.IsTrue(!game.won&&!game.running);
            Assert.AreEqual(0,game.delivered);
            Assert.IsTrue(game.cargo.All(p=>p.gameObject.activeSelf));
            File.WriteAllText("Builds/Tests/rail-unity.json",JsonUtility.ToJson(new Record{data=tape.ToArray()}));
        }
    }
}
#endif
