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
    public sealed class ChimeChecks
    {
        Scene scene;
        WindChimes game;
        Camera view;
        float previousStep;
        const float Step=1f/60;
        const string Location="Assets/PolySpecs Arcade/Wind Chimes/Wind Chimes.unity";

        [UnitySetUp] public IEnumerator Load()
        {
            previousStep=Time.captureDeltaTime;
            Time.captureDeltaTime=Step;
            SpatialInput.Reset();
            scene=EditorSceneManager.LoadSceneInPlayMode(Location,new LoadSceneParameters(LoadSceneMode.Additive));
            yield return null;yield return null;
            var roots=scene.GetRootGameObjects();
            game=roots.Select(o=>o.GetComponent<WindChimes>()).Single(g=>g);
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
                File.WriteAllBytes("Builds/Tests/chimes-"+label+".png",pixels.EncodeToPNG());
            }finally{
                view.targetTexture=oldTarget;RenderTexture.active=previous;
                Object.Destroy(pixels);Object.Destroy(target);
            }
        }

        IEnumerator Select(XRSimpleInteractable key,bool poke)
        {
            var focus=key.GetComponent<SpecsFocus>();
            var slot=poke?SpatialSource.Right:SpatialSource.Left;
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
                if(i==4)Assert.IsTrue(focus.hoverArt.activeSelf,"Hover on "+key.name);
                if(i==9)Assert.IsTrue(focus.pressedArt.activeSelf,"Press on "+key.name);
            }
            SpatialInput.Cancel(slot);SpecsHands.Lost(slot);
            yield return null;yield return null;
        }

        [UnityTest] public IEnumerator PlayThreeNotesWithHands()
        {
            Assert.AreEqual(105,game.silk.vertices.Length);
            Assert.AreEqual(240,game.silk.stiffnessFrequency);
            Assert.AreEqual(5,game.silk.coefficients.Count(c=>c.maxDistance==0));
            Assert.IsFalse(game.complete);
            // An out-of-order note must not advance the tune.
            yield return Select(game.right,false);
            for(int i=0;i<80;i++)yield return null;
            Assert.Greater(game.bead.localPosition.x,.29f);
            Assert.AreEqual(0,game.count);
            yield return Select(game.reset,true);
            Assert.AreEqual(0,game.direction);
            for(int j=0;j<3;j++){
                int ring=new[]{0,2,1}[j];
                yield return Select(j==0?game.left:j==1?game.right:game.calm,j==2);
                Assert.AreEqual(ring-1,game.direction);
                Assert.AreEqual(j,game.count);
                for(int f=0;f<240&&game.count==j;f++)yield return null;
                Assert.AreEqual(j+1,game.count,"Tip at "+game.bead.localPosition.ToString("F4"));
                Assert.IsTrue(game.notes[ring].activeSelf);
                Vector2 delta=game.bead.localPosition-game.rings[ring].localPosition;
                Assert.LessOrEqual(delta.magnitude,.077f);
                // XRI focus uses the unscaled clock even when captureDeltaTime
                // advances the simulation faster than wall time in batch mode.
                yield return new WaitForSecondsRealtime(.32f);
                foreach(var focus in game.GetComponentsInChildren<SpecsFocus>()){
                    Assert.IsFalse(focus.target.isSelected||focus.target.isHovered,focus.name);
                    Assert.IsFalse(focus.pressedArt.activeSelf||focus.hoverArt.activeSelf,focus.name);
                }
                if(j==0||j==2)Capture(j==0?"left":"win");
            }
            Assert.IsTrue(game.complete);
            yield return Select(game.reset,true);
            Assert.AreEqual(0,game.count);
            Assert.IsFalse(game.complete);
            Assert.IsTrue(game.notes.All(n=>!n.activeSelf));
        }
    }
}
#endif
