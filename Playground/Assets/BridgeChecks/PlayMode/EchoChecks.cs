#if UNITY_EDITOR
using System.Collections;
using System.IO;
using System.Linq;
using NUnit.Framework;
using UnityEditor.SceneManagement;
using UnityEngine;
using UnityEngine.SceneManagement;
using UnityEngine.TestTools;
using PolySpecs.Arcade;
using PolySpecs.XR;
using UnityEngine.XR.Interaction.Toolkit.Interactables;

namespace PolySpecs.Checks
{
    public sealed class EchoChecks
    {
        Scene scene;
        EchoKeys game;
        Camera view;
        float previousStep;
        const float Step=1f/60;
        const string Location="Assets/PolySpecs Arcade/Echo Keys/Echo Keys.unity";

        [UnitySetUp] public IEnumerator Load()
        {
            previousStep=Time.captureDeltaTime;
            Time.captureDeltaTime=Step;
            SpatialInput.Reset();
            scene=EditorSceneManager.LoadSceneInPlayMode(Location,new LoadSceneParameters(LoadSceneMode.Additive));
            yield return null;yield return null;
            var roots=scene.GetRootGameObjects();
            game=roots.Select(o=>o.GetComponent<EchoKeys>()).Single(g=>g);
            view=roots.Select(o=>o.GetComponent<Camera>()).Single(c=>c);
            foreach(var p in roots.SelectMany(o=>o.GetComponentsInChildren<SpecsInteractor>()))
                if(p.source==SpatialSource.Touch)p.enabled=false;
            Physics.SyncTransforms();
            yield return new WaitForSecondsRealtime(.16f);
        }

        [UnityTearDown] public IEnumerator Close()
        {
            Time.captureDeltaTime=previousStep;
            SpatialInput.Reset();
            SpecsHands.Lost(SpatialSource.Left);SpecsHands.Lost(SpatialSource.Right);
            if(scene.isLoaded)yield return SceneManager.UnloadSceneAsync(scene);
        }

        void Capture(string label)
        {
            var target=new RenderTexture(1200,1200,24);
            var previous=RenderTexture.active;
            var oldTarget=view.targetTexture;
            var pixels=new Texture2D(1200,1200,TextureFormat.RGB24,false);
            try{
                view.targetTexture=target;
                view.Render();
                RenderTexture.active=target;
                pixels.ReadPixels(new Rect(0,0,1200,1200),0,0);pixels.Apply();
                Directory.CreateDirectory("Builds/Tests");
                File.WriteAllBytes("Builds/Tests/echo-"+label+".png",pixels.EncodeToPNG());
            }finally{
                view.targetTexture=oldTarget;RenderTexture.active=previous;
                Object.Destroy(pixels);Object.Destroy(target);
            }
        }

        IEnumerator Select(XRSimpleInteractable key,bool poke)
        {
            var focus=key.GetComponent<SpecsFocus>();
            var slot=poke?SpatialSource.Right:SpatialSource.Left;
            // captureDeltaTime controls the tune. XRI feedback fades in real
            // time, which can run much slower on a headless test machine.
            if(focus.pressedArt.activeSelf)yield return new WaitForSecondsRealtime(.26f);
            var center=key.transform.position;
            var joints=new Pose[SpecsHands.JointCount];
            for(int i=0;i<15;i++){
                bool down=i>=5&&i<10;
                var tip=poke?center-key.transform.forward*(down?.015f:.074f):new Vector3(-.36f,.09f,-1.69f);
                for(int j=0;j<joints.Length;j++){
                    float dz=j<2?-.11f:(j-2)%5<4?.02f*((j-2)%5-3):-.11f;
                    joints[j]=new Pose(tip+key.transform.forward*dz,Quaternion.identity);
                }
                SpecsHands.Submit(slot,joints);
                bool pinch=down&&!poke;
                SpatialInput.Submit(slot,SpatialMode.Ray,view.WorldToViewportPoint(center),
                    new Ray(view.transform.position,center-view.transform.position),tip,Quaternion.identity,null,pinch,pinch?1:0);
                yield return null;
                if(i==4)Assert.IsTrue(focus.hoverArt.activeSelf,"Hover on "+key.name+", poke="+poke+", hovered="+key.isHovered+", selected="+key.isSelected+", focus="+focus.FocusAmount+", down="+focus.PressAmount);
                if(i==9)Assert.IsTrue(focus.pressedArt.activeSelf,"Press on "+key.name);
            }
            SpatialInput.Cancel(slot);SpecsHands.Lost(slot);
            yield return null;yield return null;
        }

        IEnumerator WaitForTurn()
        {
            for(int i=0;i<300&&!game.answering;i++)yield return null;
            Assert.IsTrue(game.answering,"The phrase should finish within five seconds");
        }

        [UnityTest] public IEnumerator EchoWithBothHands()
        {
            for(int i=0;i<60&&!game.ready;i++)yield return null;
            Assert.IsTrue(game.ready);
            var samples=new float[9600];
            foreach(var source in game.voices){
                Assert.AreEqual(24000,source.clip.frequency);
                Assert.AreEqual(9600,source.clip.samples);
                Assert.IsTrue(source.clip.GetData(samples,0));
                Assert.IsTrue(samples.Max()>.4f&&samples.Min()<-.4f);
            }
            yield return Select(game.keys[1],false);
            Assert.AreEqual(1,game.played);
            Assert.AreEqual(0,game.round);
            yield return Select(game.play,true);
            Assert.AreEqual(1,game.round);
            Assert.IsTrue(game.listening);
            for(int i=0;i<90&&!game.halos[0].activeSelf;i++)yield return null;
            Assert.IsTrue(game.halos[0].activeSelf);
            for(int i=0;i<6;i++)yield return null;
            Assert.AreEqual(1,game.halos.Count(h=>h.activeSelf));
            Capture("listen");
            yield return WaitForTurn();
            yield return Select(game.keys[3],true);
            Assert.AreEqual(1,game.mistakes);
            Assert.AreEqual(0,game.cursor);
            yield return WaitForTurn();
            var phrase=new[]{0,2,1,3,2};
            for(int round=1;round<=3;round++){
                if(round>1)yield return WaitForTurn();
                Assert.AreEqual(round,game.round);
                if(round==2){
                    yield return Select(game.play,false);
                    Assert.AreEqual(1,game.replays);
                    yield return WaitForTurn();
                }
                Assert.AreEqual(round+2,game.length);
                for(int i=0;i<round+2;i++){
                    var key=phrase[i];
                    yield return Select(game.keys[key],(i+round)%2==1);
                    Assert.AreEqual(i+1,game.cursor);
                    Assert.AreEqual(game.colors[key],game.steps[i].sharedMaterial);
                }
            }
            Assert.IsTrue(game.complete);
            Assert.AreEqual(1,game.mistakes);
            Assert.AreEqual(33,game.played);
            Capture("win");
            yield return Select(game.reset,true);
            Assert.AreEqual(0,game.round);
            Assert.IsFalse(game.complete);
            Assert.IsFalse(game.halos.Any(h=>h.activeSelf));
        }

        [UnityTest] public IEnumerator CancelAndReplay()
        {
            for(int i=0;i<60&&!game.ready;i++)yield return null;
            Assert.IsTrue(game.ready);
            game.Play();
            game.Press(3);
            Assert.AreEqual(0,game.played);
            var first=game.voices[0].clip;
            yield return Select(game.reset,false);
            Assert.IsFalse(game.listening);
            Assert.AreEqual(0,game.played);
            game.Play();
            yield return WaitForTurn();
            Assert.AreEqual(first,game.voices[0].clip);
            game.Press(1);
            Assert.AreEqual(1,game.cursor);
            game.Play();
            Assert.AreEqual(0,game.cursor);
            Assert.AreEqual(1,game.replays);
            Assert.IsTrue(game.listening);
        }
    }
}
#endif
