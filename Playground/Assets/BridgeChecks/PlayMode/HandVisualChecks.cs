#if UNITY_EDITOR
using System.Collections;
using System.Linq;
using NUnit.Framework;
using UnityEditor.SceneManagement;
using UnityEngine;
using UnityEngine.SceneManagement;
using UnityEngine.TestTools;
using UnityEngine.XR.Hands;
using PolySpecs.Arcade;
using PolySpecs.XR;

namespace PolySpecs.Checks
{
    public sealed class HandVisualChecks
    {
        const SpatialSource Right=SpatialSource.Right;
        Scene scene;
        T Find<T>() where T:Component=>scene.GetRootGameObjects().SelectMany(o=>o.GetComponentsInChildren<T>(true)).First();
        IEnumerator Load(string game)
        {
            SpatialInput.Reset();
            scene=EditorSceneManager.LoadSceneInPlayMode("Assets/PolySpecs Arcade/"+game+"/"+game+".unity",
                new LoadSceneParameters(LoadSceneMode.Additive));
            yield return null;yield return null;yield return new WaitForFixedUpdate();
        }
        [UnityTearDown] public IEnumerator Close()
        {
            SpatialInput.Reset();
            if(scene.isLoaded)yield return SceneManager.UnloadSceneAsync(scene);
        }
        static void Frame(Vector3 tip,Vector3 aim,bool pressed=false,bool folded=false,uint mask=SpecsHands.AllJoints)
        {
            var poses=Enumerable.Repeat(new Pose(tip-Vector3.forward*.11f,Quaternion.identity),26).ToArray();
            for(int digit=0;digit<5;digit++)for(int k=0;k<4;k++){
                int index=digit*5+k+2;
                var direction=folded&&digit>=3?Vector3.down:Vector3.forward;
                poses[index]=new Pose(tip-Vector3.forward*.06f+direction*(.02f*k),Quaternion.identity);
            }
            SpecsHands.Submit(Right,poses,mask,2u|(1u<<6)|(1u<<11)|(1u<<16)|(1u<<21));
            var origin=new Vector3(0,0,-2.15f);
            var ray=new Ray(origin,aim-origin);
            SpatialInput.Submit(Right,SpatialMode.Ray,new Vector2(.5f,.4f),ray,aim,
                Quaternion.LookRotation(ray.direction),null,pressed,pressed?1:0);
        }
        [UnityTest] public IEnumerator RayHoverPressDirectPokeAndExitAnimateWithoutMovingCollider()
        {
            yield return Load("Orbit Foundry");
            var game=Find<OrbitFoundry>();
            var rig=Find<PolyHands>();
            var hand=rig.GetComponentsInChildren<SpecsPointerVisual>().Single(v=>v.interactor.source==Right);
            var control=game.guide.GetComponent<SpecsFocus>();
            var center=game.guide.transform.position;
            var far=new Vector3(.46f,-.35f,-.72f);
            Assert.IsFalse(hand.art.gameObject.activeSelf);
            Frame(far,center);yield return null;yield return null;
            Assert.IsTrue(hand.HasTarget&&hand.art.gameObject.activeSelf&&hand.beam.gameObject.activeSelf);
            Assert.IsTrue(game.guide.isHovered&&control.hoverArt.activeSelf);
            Assert.Less(Vector3.Distance(hand.AimPoint,center),.015f);
            float hover=hand.reticle.localScale.x;
            Frame(far,center,true);yield return new WaitForSecondsRealtime(.16f);
            Assert.IsTrue(hand.Pressed&&control.pressedArt.activeSelf&&game.routes.activeSelf);
            Assert.Less(hand.reticle.localScale.x,hover);
            Frame(far,center);yield return new WaitForSecondsRealtime(.29f);
            Assert.IsFalse(control.pressedArt.activeSelf);
            Frame(center-Vector3.forward*.084f,center);yield return null;yield return null;
            Assert.IsTrue(hand.Direct&&control.hoverArt.activeSelf&&!hand.beam.gameObject.activeSelf);
            Assert.IsTrue(game.routes.activeSelf);
            Frame(center,center);yield return new WaitForSecondsRealtime(.3f);
            Assert.IsTrue(hand.Pressed&&control.pressedArt.activeSelf);
            Assert.IsFalse(game.routes.activeSelf);
            Assert.AreEqual(center,game.guide.transform.position);
            SpatialInput.Cancel(Right);yield return new WaitForSecondsRealtime(.32f);
            Assert.IsFalse(hand.art.gameObject.activeSelf||control.pressedArt.activeSelf||control.hoverArt.activeSelf);
            Assert.IsFalse(game.guide.isSelected||game.guide.isHovered);
        }
        [UnityTest] public IEnumerator KnuckleFoldedVictoryDwellsAndRequiresRelease()
        {
            yield return Load("Orbit Foundry");
            var game=Find<OrbitFoundry>();
            var p=new Vector3(.3f,.3f,-.8f);
            Frame(p,p,false,true);
            Assert.Less(SpecsHands.Curl(Right,Fingers.Ring),.01f);
            Assert.Greater(SpecsHands.Flexion(Right,Fingers.Ring),.95f);
            // Inspect an exact number of updates. A busy Editor may take
            // more than the entire dwell period to draw one frame.
            yield return null;yield return null;
            Assert.Greater(game.vSign.HoldProgress,0);Assert.IsFalse(game.routes.activeSelf);
            float deadline=Time.realtimeSinceStartup+2;
            while(!game.vSign.Recognized&&Time.realtimeSinceStartup<deadline)yield return null;
            Assert.IsTrue(game.routes.activeSelf&&game.vSign.Recognized);
            Frame(p,p);yield return null;yield return null;
            Assert.IsTrue(game.vSign.Recognized);
            Frame(p,p,false,true);yield return null;yield return null;
            Assert.IsTrue(game.routes.activeSelf);
            Frame(p,p);deadline=Time.realtimeSinceStartup+2;
            while(game.vSign.Recognized&&Time.realtimeSinceStartup<deadline)yield return null;
            Assert.IsFalse(game.vSign.Recognized);
            Frame(p,p,false,true);deadline=Time.realtimeSinceStartup+2;
            while(!game.vSign.Recognized&&Time.realtimeSinceStartup<deadline)yield return null;
            Assert.IsTrue(game.vSign.Recognized);
            Assert.IsFalse(game.routes.activeSelf);
        }
        [UnityTest] public IEnumerator XRHandsSkeletonShowsMeasurementsAndClearsPartialAndFullTrackingLoss()
        {
            yield return Load("Signal Garden");
            var game=Find<SignalGarden>();
            var hand=game.rightHand;
            var p=new Vector3(.36f,.32f,-.45f);
            Frame(p,p);yield return null;yield return null;yield return null;
            Assert.AreEqual(Handedness.Right,hand.handedness);
            Assert.AreEqual(26,hand.TrackedCount);Assert.AreEqual(5,hand.EstimatedCount);
            Assert.AreSame(hand.inferred,hand.markers[1].sharedMaterial);
            Assert.AreSame(hand.measured,hand.markers[10].sharedMaterial);
            Assert.Less(Vector3.Distance(p,hand.joints[10].position),.0001f);
            Assert.IsTrue(hand.bones[9].gameObject.activeSelf);
            Frame(p,p,false,false,SpecsHands.AllJoints^(1u<<10));
            yield return null;yield return null;yield return null;
            Assert.AreEqual(25,hand.TrackedCount);
            Assert.IsFalse(hand.joints[10].gameObject.activeSelf||hand.bones[9].gameObject.activeSelf);
            Assert.IsTrue(hand.bones[8].gameObject.activeSelf);
            SpatialInput.Cancel(Right);yield return null;yield return null;yield return null;
            Assert.AreEqual(0,hand.TrackedCount);
            Assert.IsTrue(hand.joints.Concat(hand.bones).All(t=>!t.gameObject.activeSelf));
        }
    }
}
#endif
