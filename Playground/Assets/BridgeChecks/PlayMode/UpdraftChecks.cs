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

namespace PolySpecs.Checks
{
    public sealed class UpdraftChecks
    {
        Scene scene;
        Updraft game;
        UpdraftControl reset;
        Camera view;
        float oldStep;

        [UnitySetUp] public IEnumerator Load()
        {
            SpatialInput.Reset();
            oldStep=Time.captureDeltaTime;
            Time.captureDeltaTime=1f/60;
            scene=EditorSceneManager.LoadSceneInPlayMode("Assets/PolySpecs Arcade/Updraft/Updraft.unity",
                new LoadSceneParameters(LoadSceneMode.Additive));
            yield return null;yield return null;
            var roots=scene.GetRootGameObjects();
            game=roots.Select(o=>o.GetComponent<Updraft>()).Single(g=>g);
            view=roots.Select(o=>o.GetComponent<Camera>()).Single(c=>c);
            reset=game.GetComponentsInChildren<UpdraftControl>().Single(c=>c.kind==UpdraftControl.Instrument.Reset);
            // Keep the editor cursor from contributing a third pointer.
            foreach(var p in roots.SelectMany(o=>o.GetComponentsInChildren<SpecsInteractor>()))
                if(p.source==SpatialSource.Touch)p.enabled=false;
            Physics.SyncTransforms();
            yield return new WaitForSecondsRealtime(.2f);
        }

        [UnityTearDown] public IEnumerator Close()
        {
            Time.captureDeltaTime=oldStep;
            SpatialInput.Reset();
            SpecsHands.Lost(SpatialSource.Left);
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
                File.WriteAllBytes("Builds/Tests/updraft-"+name+".png",pixels.EncodeToPNG());
            }finally{
                view.targetTexture=previousTarget;RenderTexture.active=previous;
                Object.Destroy(pixels);Object.Destroy(target);
            }
        }

        void Aim(UpdraftControl control,SpatialSource slot,int stop,bool down,bool touch=false)
        {
            var point=control.transform.position-Vector3.forward*.052f;
            if(control==game.heading){
                float a=(stop-2)*31*Mathf.Deg2Rad;
                point+=new Vector3(Mathf.Sin(a),Mathf.Cos(a),0)*.112f;
            }
            if(control==game.lift)point+=Vector3.right*((stop-2)*.09f);
            var tip=touch?point-Vector3.forward*(down?0:.055f):
                new Vector3(slot==SpatialSource.Left?-.25f:.25f,-.65f,-1.5f);
            bool pinch=down&&!touch;
            var joints=new Pose[SpecsHands.JointCount];
            for(int i=0;i<joints.Length;i++){
                float dz=i<2?-.11f:(i-2)%5<4?.02f*((i-2)%5-3):-.11f;
                joints[i]=new Pose(tip+Vector3.forward*dz,Quaternion.identity);
            }
            SpecsHands.Submit(slot,joints);
            SpatialInput.Submit(slot,SpatialMode.Ray,view.WorldToViewportPoint(point),
                new Ray(view.transform.position,point-view.transform.position),tip,Quaternion.identity,null,pinch,pinch?1:0);
        }

        IEnumerator Clear()
        {
            foreach(var hand in new[]{SpatialSource.Left,SpatialSource.Right}){
                SpatialInput.Cancel(hand);
                SpecsHands.Lost(hand);
            }
            yield return null;yield return null;
        }

        IEnumerator Press(UpdraftControl button,bool touch,bool blocked=false)
        {
            for(int phase=0;phase<3;phase++){
                for(int i=0;i<4;i++){
                    Aim(button,SpatialSource.Right,0,phase==1,touch);
                    yield return null;
                }
                if(phase==0)Assert.Greater(button.hover,0,button.name);
                if(phase==1)Assert.AreEqual(!blocked,button.pressure>0,button.name);
            }
            yield return Clear();
        }

        IEnumerator SetControls(int wind,int lift,bool useFingerOnDial)
        {
            Assert.AreEqual(wind,game.heading.target);
            Assert.AreEqual(lift,game.lift.target);
            for(int phase=0;phase<4;phase++){
                for(int i=0;i<(phase==2?10:4);i++){
                    bool down=phase==1||phase==2;
                    Aim(game.heading,SpatialSource.Left,phase<2?2:wind,down,useFingerOnDial);
                    Aim(game.lift,SpatialSource.Right,phase<2?2:lift,down,!useFingerOnDial);
                    yield return null;
                }
                if(phase==2){
                    Assert.Greater(game.heading.pressure,0);
                    Assert.Greater(game.lift.pressure,0);
                    Assert.AreEqual(wind,game.heading.value);
                    Assert.AreEqual(lift,game.lift.value);
                    Assert.IsTrue(game.heading.matched.activeSelf&&game.lift.matched.activeSelf);
                    Assert.IsTrue(game.Ready&&game.readyKey.activeSelf);
                    // The controls ease in real time, even with captureDeltaTime set.
                    yield return new WaitForSecondsRealtime(.22f);
                    if(wind==0)Render("controls");
                }
            }
            yield return Clear();
        }

        [UnityTest] public IEnumerator TwoHandsAndThreeOutposts()
        {
            Render("home");
            yield return Press(game.launch,false,true);
            Assert.IsFalse(game.flying);
            for(int i=0;i<8;i++){
                Aim(game.heading,SpatialSource.Left,i<4?2:4,true);
                yield return null;
            }
            Assert.AreEqual(4,game.heading.value);
            yield return Clear();
            Assert.AreEqual(2,game.heading.value,"Lost tracking must roll back the detent");
            yield return SetControls(0,3,false);
            yield return Press(game.launch,true);
            Assert.IsTrue(game.flying&&game.flare.activeSelf);
            yield return Press(reset,false);
            Assert.IsFalse(game.flying);
            Assert.AreEqual(0,game.delivered);
            Assert.AreEqual(2,game.heading.value);
            Assert.AreEqual(0,game.lift.value);
            for(int index=0;index<3;index++){
                yield return SetControls(new[]{0,4,2}[index],new[]{3,1,4}[index],index==1);
                yield return Press(game.launch,index!=1);
                Assert.IsTrue(game.flying&&game.flare.activeSelf);
                for(int f=0;f<180&&game.flying;f++){
                    if(f==46&&index==1)Render("flight");
                    yield return null;
                }
                Assert.IsFalse(game.flying);
                Assert.AreEqual(index+1,game.delivered);
                Assert.IsTrue(game.lights[index].activeSelf&&game.progress[index].activeSelf);
                Assert.IsFalse(game.flare.activeSelf);
                Assert.IsFalse(game.heading.isHovered||game.lift.isHovered);
                yield return new WaitForSecondsRealtime(.15f);
                Assert.AreEqual(0,game.heading.hover);
                Assert.AreEqual(0,game.lift.hover);
            }
            Assert.IsTrue(game.complete);
            Assert.AreEqual("Done",game.action.text);
            Assert.AreEqual("3 / 3",game.counter.text);
            Render("win");
            yield return Press(reset,true);
            Assert.AreEqual(0,game.delivered);
            Assert.IsFalse(game.complete);
            Assert.IsFalse(game.lights.Any(x=>x.activeSelf)||game.progress.Any(x=>x.activeSelf));
        }
    }
}
#endif
