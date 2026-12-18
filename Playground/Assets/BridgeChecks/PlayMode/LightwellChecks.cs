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
    public sealed class LightwellChecks
    {
        Scene scene;
        Lightwell game;
        Camera view;
        float previousStep;
        const float Step=1f/60;
        const string Location="Assets/PolySpecs Arcade/Lightwell/Lightwell.unity";

        [UnitySetUp] public IEnumerator Load()
        {
            previousStep=Time.captureDeltaTime;
            Time.captureDeltaTime=Step;
            SpatialInput.Reset();
            scene=EditorSceneManager.LoadSceneInPlayMode(Location,new LoadSceneParameters(LoadSceneMode.Additive));
            yield return null;yield return null;
            var roots=scene.GetRootGameObjects();
            game=roots.Select(o=>o.GetComponent<Lightwell>()).Single(g=>g);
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
                File.WriteAllBytes("Builds/Tests/well-"+label+".png",pixels.EncodeToPNG());
            }finally{
                view.targetTexture=oldTarget;RenderTexture.active=previous;
                Object.Destroy(pixels);Object.Destroy(target);
            }
        }

        IEnumerator Select(XRSimpleInteractable key,bool poke)
        {
            var focus=key.GetComponent<SpecsFocus>();
            var slot=poke?SpatialSource.Right:SpatialSource.Left;
            // captureDeltaTime controls the board. XRI feedback fades in real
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
                    new Ray(view.transform.position,poke?Vector3.up:center-view.transform.position),tip,Quaternion.identity,null,pinch,pinch?1:0);
                yield return null;
                if(i==4)Assert.IsTrue(focus.hoverArt.activeSelf,"Hover on "+key.name+", poke="+poke+", hovered="+key.isHovered+", selected="+key.isSelected+", focus="+focus.FocusAmount+", down="+focus.PressAmount);
                if(i==9)Assert.IsTrue(focus.pressedArt.activeSelf,"Press on "+key.name);
            }
            SpatialInput.Cancel(slot);SpecsHands.Lost(slot);
            yield return null;yield return null;
        }

        [UnityTest] public IEnumerator RayAndPokeAcrossThreeCircuits()
        {
            Assert.AreEqual(0,game.lamps);
            yield return Select(game.hint,true);
            Assert.AreEqual(12,game.marked);
            Assert.AreEqual("Turn once",game.prompt.text);
            yield return Select(game.tiles[12],false);
            Assert.AreEqual(1,game.moves);
            Assert.AreEqual(-1,game.marked);
            yield return Select(game.undo,true);
            Assert.AreEqual(0,game.moves);
            yield return Select(game.tiles[12],true);
            Assert.AreEqual(1,game.lamps);
            yield return Select(game.reset,false);
            Assert.AreEqual(0,game.moves);
            Assert.AreEqual(0,game.lamps);

            var answer=new[]{
                new[]{12,16,8},
                new[]{6,1,12,18,18,16,21},
                new[]{20,16,16,11,1,17,7,8,9,18,23,23}
            };
            for(int k=0;k<answer.Length;k++){
                Assert.AreEqual(k,game.level);
                int n=0;
                foreach(int i in answer[k]){
                    Assert.IsTrue(game.tiles[i].gameObject.activeInHierarchy,"Socket "+i);
                    var start=game.tiles[i].transform.position;
                    yield return Select(game.tiles[i],(n+k)%2==1);
                    Assert.AreEqual(++n,game.moves);
                    Assert.AreEqual(start,game.tiles[i].transform.position);
                }
                for(int i=0;i<36;i++)yield return null;
                Assert.AreEqual(3,game.lamps);
                Assert.AreEqual(k==2?"Replay":"Next",game.action.text);
                Assert.IsTrue(game.stars.All(star=>star.sharedMaterial==game.warm));
                var goal=Lightwell.Circuit(k);
                for(int i=0;i<goal.Length;i++){
                    if(goal[i]==0)continue;
                    int shape=Lightwell.Shape(goal[i],out int angle);
                    var mesh=game.wires[i];
                    Assert.AreEqual(game.shapes[shape],mesh.sharedMesh);
                    Assert.AreEqual(game.warm,game.filaments[i].sharedMaterial);
                    float degrees=Quaternion.Angle(mesh.transform.localRotation,Quaternion.Euler(0,0,-90*angle));
                    Assert.IsTrue(degrees<.12f||(shape==2&&Mathf.Abs(degrees-180)<.12f),"Rotation "+i);
                }
                yield return new WaitForSecondsRealtime(.35f);
                Capture("solved-"+(k+1));
                yield return Select(game.hint,k%2==0);
            }
            Assert.AreEqual(0,game.level);
            Assert.AreEqual(0,game.moves);
            Assert.AreEqual(0,game.lamps);
        }

        [UnityTest] public IEnumerator ResetDuringTurnAndRecoverAfterLostHand()
        {
            game.Rotate(12);
            game.Rotate(12);
            game.Undo();
            Assert.AreEqual(1,game.lamps);
            yield return null;
            game.ResetBoard();
            game.Rotate(10);
            game.Rotate(20);
            game.Rotate(-1);
            Assert.AreEqual(0,game.moves);
            var key=game.tiles[16];
            var focus=key.GetComponent<SpecsFocus>();
            var p=key.transform.position;
            for(int i=0;i<8;i++){
                SpatialInput.Submit(SpatialSource.Left,SpatialMode.Ray,view.WorldToViewportPoint(p),
                    new Ray(view.transform.position,p-view.transform.position),Vector3.back*2,Quaternion.identity,null,false,0);
                yield return null;
            }
            Assert.IsTrue(focus.hoverArt.activeSelf);
            SpatialInput.Cancel(SpatialSource.Left);SpecsHands.Lost(SpatialSource.Left);
            yield return new WaitForSecondsRealtime(.35f);
            Assert.IsFalse(focus.hoverArt.activeSelf);
            Assert.IsFalse(focus.pressedArt.activeSelf);
            Assert.IsFalse(key.isHovered);
            Assert.AreEqual(0,game.moves);
            game.enabled=false;
            game.enabled=true;
            yield return Select(key,true);
            Assert.AreEqual(1,game.moves);
            Assert.AreEqual(1,game.lamps);
        }
    }
}
#endif
