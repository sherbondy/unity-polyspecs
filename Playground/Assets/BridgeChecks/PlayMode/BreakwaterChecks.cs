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
    public sealed class BreakwaterChecks
    {
        Scene scene;
        Breakwater game;
        Camera view;
        float oldStep;

        [UnitySetUp] public IEnumerator Load()
        {
            SpatialInput.Reset();
            oldStep=Time.captureDeltaTime;
            Time.captureDeltaTime=1f/60;
            scene=EditorSceneManager.LoadSceneInPlayMode("Assets/PolySpecs Arcade/Breakwater/Breakwater.unity",
                new LoadSceneParameters(LoadSceneMode.Additive));
            yield return null;yield return null;
            var roots=scene.GetRootGameObjects();
            game=roots.Select(o=>o.GetComponent<Breakwater>()).Single(g=>g);
            view=roots.Select(o=>o.GetComponent<Camera>()).Single(c=>c);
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
            var target=new RenderTexture(1440,1152,24);
            var previous=RenderTexture.active;
            var previousTarget=view.targetTexture;
            var pixels=new Texture2D(1440,1152,TextureFormat.RGB24,false);
            try{
                view.targetTexture=target;
                view.Render();
                RenderTexture.active=target;
                pixels.ReadPixels(new Rect(0,0,1440,1152),0,0);
                pixels.Apply();
                Directory.CreateDirectory("Builds/Tests");
                File.WriteAllBytes("Builds/Tests/breakwater-"+name+".png",pixels.EncodeToPNG());
            }finally{
                view.targetTexture=previousTarget;RenderTexture.active=previous;
                Object.Destroy(pixels);Object.Destroy(target);
            }
        }

        void Aim(int id,SpatialSource slot,bool down,bool poke)
        {
            var control=game.keys[id];
            var normal=control.transform.forward;
            var point=control.transform.position-normal*.056f;
            var tip=poke?point-normal*(down?0:.055f):
                new Vector3(slot==SpatialSource.Left?-.29f:.29f,.13f,-1.64f);
            bool pinch=down&&!poke;
            var joints=new Pose[SpecsHands.JointCount];
            for(int i=0;i<joints.Length;i++){
                float dz=i<2?-.11f:(i-2)%5<4?.02f*((i-2)%5-3):-.11f;
                joints[i]=new Pose(tip+normal*dz,Quaternion.identity);
            }
            SpecsHands.Submit(slot,joints);
            SpatialInput.Submit(slot,SpatialMode.Ray,view.WorldToViewportPoint(point),
                new Ray(view.transform.position,point-view.transform.position),tip,Quaternion.identity,null,pinch,pinch?1:0);
        }
        IEnumerator Clear()
        {
            foreach(var side in new[]{SpatialSource.Left,SpatialSource.Right}){
                SpatialInput.Cancel(side);SpecsHands.Lost(side);
            }
            yield return null;yield return null;
        }
        IEnumerator Key(int id,bool poke,bool both=false)
        {
            var key=game.keys[id];
            for(int phase=0;phase<3;phase++){
                for(int f=0;f<5;f++){
                    Aim(id,SpatialSource.Right,phase==1,poke);
                    if(both)Aim(2,SpatialSource.Left,phase==1,!poke);
                    yield return null;
                }
                if(phase==0)Assert.Greater(key.hover,0,key.name+" hover");
                if(phase==1){
                    Assert.Greater(key.pressure,0,key.name+" down");
                    Assert.IsTrue(key.isFocused&&key.focusBar.activeSelf,key.name+" focus");
                    if(both){
                        Assert.Greater(game.keys[2].pressure,0);
                        Assert.IsTrue(game.keys[2].isFocused);
                        Render("pair");
                    }
                }
            }
            Assert.IsTrue(key.isFocused,key.name+" retains focus");
            yield return Clear();
        }
        IEnumerator Settled()
        {
            for(int i=0;i<30;i++)yield return null;
            Assert.IsTrue(game.IsOpen,game.prompt.text+" mask "+game.selected);
            for(int j=0;j<3;j++){
                float x=.36f*(j-1);
                Assert.IsFalse(game.raised[j].activeSelf);
                Assert.IsTrue(game.seabed.Raycast(new Ray(new Vector3(x+.006f,.8f,.003f),Vector3.down),out var hit,2));
                Assert.Less(hit.point.y,Breakwater.Sea);
            }
        }
        [UnityTest] public IEnumerator LoadsAndReset()
        {
            Assert.AreEqual(3,game.selected);
            Assert.IsFalse(game.IsOpen);
            Assert.IsTrue(game.seabed.terrainData==game.shore.terrainData);
            Render("home");
            yield return Key(3,true);
            Assert.AreEqual(0,game.hint);
            Render("hint");
            yield return Key(0,false);
            yield return Settled();
            yield return Key(4,false);
            Assert.IsTrue(game.sailing);
            yield return Key(5,true);
            Assert.IsFalse(game.sailing);
            Assert.AreEqual(0,game.turns);
            for(int leg=0;leg<3;leg++){
                yield return Key(0,leg==1,leg>0);
                if(leg==2)yield return Key(1,true);
                yield return Settled();
                yield return Key(4,leg!=1);
                Assert.IsTrue(game.sailing);
                for(int i=0;i<195&&game.sailing;i++){
                    if(i==62&&leg==0)Render("sail");
                    yield return null;
                }
                Assert.AreEqual(leg+1,game.crossings);
            }
            Assert.IsTrue(game.won);
            Assert.AreEqual(6,game.turns);
            Assert.AreEqual("Again",game.sail.text);
            Render("win");
            yield return Key(4,false);
            Assert.AreEqual(3,game.selected);
            Assert.AreEqual(0,game.crossings);
            Assert.IsFalse(game.won);
        }
    }
}
#endif
